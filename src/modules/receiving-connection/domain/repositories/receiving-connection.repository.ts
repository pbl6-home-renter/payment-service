import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ReceivingConnection } from '../entities/receiving-connection.entity';
import { PaymentEnvironment } from '../enums/payment-environment.enum';

export interface ReceivingConnectionRepository {
  /**
   * Inserts or updates. Throws `PaymentAccountAlreadyAssignedException` when another
   * active/monitored connection holds the provider account, and
   * `ReceivingConnectionConcurrentChangeException` when the landlord already has
   * another active connection.
   */
  save(
    connection: ReceivingConnection,
    context?: TransactionContext,
  ): Promise<void>;

  findById(id: Uuid): Promise<ReceivingConnection | null>;

  findActiveByLandlord(landlordId: Uuid): Promise<ReceivingConnection | null>;

  /** Locks the landlord's active connection so account changes run one at a time. */
  findActiveByLandlordForUpdate(
    landlordId: Uuid,
    context: TransactionContext,
  ): Promise<ReceivingConnection | null>;

  /** The active or monitored connection holding a provider account (matching, assignment checks). */
  findTrackedByProviderAccount(
    environment: PaymentEnvironment,
    providerAccountId: string,
    context?: TransactionContext,
  ): Promise<ReceivingConnection | null>;

  findMonitoredByLandlordAndProviderAccount(
    landlordId: Uuid,
    environment: PaymentEnvironment,
    providerAccountId: string,
    context?: TransactionContext,
  ): Promise<ReceivingConnection | null>;

  /** Monitored connections whose window ended at or before `now`, oldest first. */
  findMonitoredDueForClosing(
    now: Date,
    limit: number,
  ): Promise<ReceivingConnection[]>;
}
