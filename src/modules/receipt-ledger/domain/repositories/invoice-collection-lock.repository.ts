import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceCollectionLock } from '../entities/invoice-collection-lock.entity';

export interface InvoiceCollectionLockRepository {
  /**
   * Creates the invoice's lock row if missing, then locks it for the rest of the
   * transaction. Every allocation and cancellation reservation must call this first.
   */
  getOrCreateForUpdate(
    invoiceId: Uuid,
    landlordId: Uuid,
    context: TransactionContext,
  ): Promise<InvoiceCollectionLock>;

  findByInvoiceId(
    invoiceId: Uuid,
    context?: TransactionContext,
  ): Promise<InvoiceCollectionLock | null>;

  /** Void cancellations pending since before `olderThan`, for the recovery worker. */
  findPendingVoidsOlderThan(
    olderThan: Date,
    limit: number,
  ): Promise<InvoiceCollectionLock[]>;

  save(
    lock: InvoiceCollectionLock,
    context?: TransactionContext,
  ): Promise<void>;
}
