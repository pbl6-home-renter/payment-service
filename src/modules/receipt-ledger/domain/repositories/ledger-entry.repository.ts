import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { LedgerEntry } from '../entities/ledger-entry.entity';

/** Append-only: entries are never updated or deleted. */
export interface LedgerEntryRepository {
  /**
   * Throws `ReceiptAlreadyAllocatedException` when the receipt already has an allocation,
   * and `LedgerIdempotencyConflictException` when the landlord's Idempotency-Key is taken.
   */
  append(entry: LedgerEntry, context?: TransactionContext): Promise<void>;

  findAllocationByReceipt(
    receiptId: Uuid,
    context?: TransactionContext,
  ): Promise<LedgerEntry | null>;

  /** Locks the allocation so concurrent adjustments of one receipt run one at a time. */
  findAllocationByReceiptForUpdate(
    receiptId: Uuid,
    context: TransactionContext,
  ): Promise<LedgerEntry | null>;

  /** Allocation plus adjustments of one receipt; 0 when unallocated. */
  sumEffectiveByReceipt(
    receiptId: Uuid,
    context?: TransactionContext,
  ): Promise<number>;

  /** Collected amount of an invoice (refunds are not subtracted). */
  sumEffectiveByInvoice(
    invoiceId: Uuid,
    context?: TransactionContext,
  ): Promise<number>;

  findByLandlordIdempotencyKey(
    landlordId: Uuid,
    idempotencyKey: Uuid,
    context?: TransactionContext,
  ): Promise<LedgerEntry | null>;
}
