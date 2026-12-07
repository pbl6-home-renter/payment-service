import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { MoneyReceipt } from '../entities/money-receipt.entity';
import { SepaySourceKey } from '../value-objects/sepay-source-key.vo';

export interface MoneyReceiptInsertResult {
  /** The stored receipt: the new one, or the one already recorded for the same source. */
  receipt: MoneyReceipt;
  inserted: boolean;
}

export interface MoneyReceiptRepository {
  /**
   * Inserts once per source: `sourceKey` / `providerTransactionId` for SePay,
   * `(landlordId, idempotencyKey)` for manual receipts. A replay (even a concurrent
   * one) returns the existing receipt with `inserted: false`.
   */
  insertOnce(
    receipt: MoneyReceipt,
    context?: TransactionContext,
  ): Promise<MoneyReceiptInsertResult>;

  /** Persists status changes of an existing receipt. */
  save(receipt: MoneyReceipt, context?: TransactionContext): Promise<void>;

  findById(
    id: Uuid,
    context?: TransactionContext,
  ): Promise<MoneyReceipt | null>;

  findByIdForUpdate(
    id: Uuid,
    context: TransactionContext,
  ): Promise<MoneyReceipt | null>;

  findBySourceKey(
    sourceKey: SepaySourceKey,
    context?: TransactionContext,
  ): Promise<MoneyReceipt | null>;

  findByProviderTransactionId(
    providerTransactionId: string,
    context?: TransactionContext,
  ): Promise<MoneyReceipt | null>;

  /** Serializes receipt resolution and alias writes for one SePay transaction ID. */
  lockSepayIdentity(
    providerTransactionId: string,
    context: TransactionContext,
  ): Promise<void>;

  recordSepayIdentity(
    receiptId: Uuid,
    providerTransactionId: string,
    context: TransactionContext,
  ): Promise<void>;

  findByLandlordIdempotencyKey(
    landlordId: Uuid,
    idempotencyKey: Uuid,
    context?: TransactionContext,
  ): Promise<MoneyReceipt | null>;

  /** Receipts held while the invoice cancellation is reserved, locked for re-allocation. */
  findHeldForInvoiceForUpdate(
    invoiceId: Uuid,
    context: TransactionContext,
  ): Promise<MoneyReceipt[]>;
}
