import { BaseEntity } from 'shared/domain/base/base.entity';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { AllocationSource } from '../enums/allocation-source.enum';
import { LedgerEntryKind } from '../enums/ledger-entry-kind.enum';
import { AdjustmentExceedsEffectiveAmountException } from '../exceptions/adjustment-exceeds-effective-amount.exception';
import { AdjustmentNotAllowedException } from '../exceptions/adjustment-not-allowed.exception';
import { IdempotencyRecord } from '../value-objects/idempotency-record.vo';
import { SignedVndAmount } from '../value-objects/signed-vnd-amount.vo';
import {
  AdjustReceiptProps,
  AllocateReceiptProps,
  LedgerEntryProps,
} from './ledger-entry.props';

/**
 * Immutable ledger line. Only allocations and adjustments count toward an invoice's
 * collected amount; a receipt has at most one allocation (enforced by the database).
 */
export class LedgerEntry extends BaseEntity {
  readonly receiptId: Uuid;
  readonly invoiceId: Uuid;
  readonly landlordId: Uuid;
  readonly kind: LedgerEntryKind;
  readonly amount: SignedVndAmount;
  readonly allocationSource: AllocationSource | null;
  readonly reason: string | null;
  readonly actorId: Uuid | null;
  readonly occurredAt: Date;
  readonly idempotency: IdempotencyRecord | null;

  private constructor(props: LedgerEntryProps) {
    super(props.id, props.createdAt, props.updatedAt);
    this.receiptId = props.receiptId;
    this.invoiceId = props.invoiceId;
    this.landlordId = props.landlordId;
    this.kind = props.kind;
    this.amount = props.amount;
    this.allocationSource = props.allocationSource;
    this.reason = props.reason;
    this.actorId = props.actorId;
    this.occurredAt = props.occurredAt;
    this.idempotency = props.idempotency;
  }

  static allocate(props: AllocateReceiptProps): LedgerEntry {
    const reason = props.reason?.trim() || null;
    if (props.source === AllocationSource.REVIEW && !reason) {
      throw new ValidationException('A review allocation needs a reason');
    }
    if (props.source !== AllocationSource.AUTO && !props.actorId) {
      throw new ValidationException('A manual allocation needs an actor');
    }
    return LedgerEntry.createNew({
      receiptId: props.receiptId,
      invoiceId: props.invoiceId,
      landlordId: props.landlordId,
      kind: LedgerEntryKind.ALLOCATION,
      amount: SignedVndAmount.of(props.amount.value),
      allocationSource: props.source,
      reason,
      actorId: props.actorId ?? null,
      occurredAt: props.occurredAt,
      idempotency: null,
    });
  }

  /**
   * Signed correction of a manual receipt. `currentEffective` is the receipt's
   * allocation plus earlier adjustments, read under the allocation row lock.
   */
  static adjust(
    allocation: LedgerEntry,
    currentEffective: number,
    props: AdjustReceiptProps,
  ): LedgerEntry {
    if (
      allocation.kind !== LedgerEntryKind.ALLOCATION ||
      allocation.allocationSource !== AllocationSource.MANUAL_RECEIPT
    ) {
      throw new AdjustmentNotAllowedException();
    }
    if (currentEffective + props.delta.value < 0) {
      throw new AdjustmentExceedsEffectiveAmountException();
    }
    const reason = props.reason?.trim();
    if (!reason) {
      throw new ValidationException('An adjustment needs a reason');
    }
    return LedgerEntry.createNew({
      receiptId: allocation.receiptId,
      invoiceId: allocation.invoiceId,
      landlordId: allocation.landlordId,
      kind: LedgerEntryKind.ADJUSTMENT,
      amount: props.delta,
      allocationSource: null,
      reason,
      actorId: props.actorId,
      occurredAt: new Date(),
      idempotency: props.idempotency,
    });
  }

  static reconstitute(props: LedgerEntryProps): LedgerEntry {
    return new LedgerEntry(props);
  }

  private static createNew(
    props: Omit<LedgerEntryProps, 'id' | 'createdAt' | 'updatedAt'>,
  ): LedgerEntry {
    const now = new Date();
    return new LedgerEntry({
      ...props,
      id: generateUuid(),
      createdAt: now,
      updatedAt: now,
    });
  }
}
