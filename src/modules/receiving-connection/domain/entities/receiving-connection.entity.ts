import { AggregateRoot } from 'shared/domain/base/aggregate-root';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { RECEIVING_CONNECTION_MONITOR_DAYS } from '../constants/receiving-connection.constants';
import { PaymentEnvironment } from '../enums/payment-environment.enum';
import { ReceivingConnectionStatus } from '../enums/receiving-connection-status.enum';
import { InvalidReceivingConnectionTransitionException } from '../exceptions/invalid-receiving-connection-transition.exception';
import { BankAccount } from '../value-objects/bank-account.vo';
import {
  CreateVerifiedReceivingConnectionProps,
  ReceivingConnectionProps,
} from './receiving-connection.props';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Payment's own copy of a landlord's verified SePay receiving account.
 * Lifecycle: active -> monitored (replaced) -> closed. Only `active` issues QR codes;
 * `active` and a still-monitored account may auto-match incoming money.
 * Transition times are `updatedAt` (and `audit_logs` when a use case audits them).
 */
export class ReceivingConnection extends AggregateRoot {
  private constructor(
    id: Uuid,
    readonly landlordId: Uuid,
    readonly environment: PaymentEnvironment,
    readonly providerAccountId: string,
    readonly bankAccount: BankAccount,
    private _status: ReceivingConnectionStatus,
    private _monitorUntil: Date | null,
    createdAt: Date,
    updatedAt: Date,
  ) {
    super(id, createdAt, updatedAt);
  }

  static createVerified(
    props: CreateVerifiedReceivingConnectionProps,
  ): ReceivingConnection {
    const providerAccountId = props.providerAccountId?.trim();
    if (!providerAccountId) {
      throw new ValidationException('providerAccountId is required');
    }
    const now = new Date();
    return ReceivingConnection.reconstitute({
      ...props,
      id: generateUuid(),
      providerAccountId,
      status: ReceivingConnectionStatus.ACTIVE,
      monitorUntil: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  static reconstitute(props: ReceivingConnectionProps): ReceivingConnection {
    return new ReceivingConnection(
      props.id,
      props.landlordId,
      props.environment,
      props.providerAccountId,
      props.bankAccount,
      props.status,
      props.monitorUntil,
      props.createdAt,
      props.updatedAt,
    );
  }

  get status(): ReceivingConnectionStatus {
    return this._status;
  }

  get monitorUntil(): Date | null {
    return this._monitorUntil;
  }

  /** The landlord switched to another account: keep matching this one for a while. */
  markReplaced(now: Date = new Date()): void {
    this.assertStatus(
      ReceivingConnectionStatus.ACTIVE,
      ReceivingConnectionStatus.MONITORED,
    );
    this._status = ReceivingConnectionStatus.MONITORED;
    this._monitorUntil = new Date(
      now.getTime() + RECEIVING_CONNECTION_MONITOR_DAYS * DAY_MS,
    );
  }

  /** The landlord switched back to this still-monitored account. */
  reactivate(): void {
    this.assertStatus(
      ReceivingConnectionStatus.MONITORED,
      ReceivingConnectionStatus.ACTIVE,
    );
    this._status = ReceivingConnectionStatus.ACTIVE;
    this._monitorUntil = null;
  }

  /** Every related invoice is fully collected, or the monitoring window ended. */
  close(): void {
    this.assertStatus(
      ReceivingConnectionStatus.MONITORED,
      ReceivingConnectionStatus.CLOSED,
    );
    this._status = ReceivingConnectionStatus.CLOSED;
  }

  canIssueQr(): boolean {
    return this._status === ReceivingConnectionStatus.ACTIVE;
  }

  canMatch(at: Date = new Date()): boolean {
    return (
      this._status === ReceivingConnectionStatus.ACTIVE ||
      (this._status === ReceivingConnectionStatus.MONITORED &&
        !this.isMonitoringExpired(at))
    );
  }

  isMonitoringExpired(at: Date = new Date()): boolean {
    return (
      this._status === ReceivingConnectionStatus.MONITORED &&
      this._monitorUntil !== null &&
      at.getTime() >= this._monitorUntil.getTime()
    );
  }

  private assertStatus(
    expected: ReceivingConnectionStatus,
    target: ReceivingConnectionStatus,
  ): void {
    if (this._status !== expected) {
      throw new InvalidReceivingConnectionTransitionException(
        this.id,
        this._status,
        target,
      );
    }
  }
}
