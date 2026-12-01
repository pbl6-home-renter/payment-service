import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceRefund } from '../entities/invoice-refund.entity';

export interface InvoiceRefundInsertResult {
  /** The stored refund: the new one, or the one already recorded with the same key. */
  refund: InvoiceRefund;
  inserted: boolean;
}

export interface InvoiceRefundRepository {
  /** Inserts once per `(landlordId, idempotencyKey)`; a replay returns the stored refund. */
  insertOnce(
    refund: InvoiceRefund,
    context?: TransactionContext,
  ): Promise<InvoiceRefundInsertResult>;

  findByLandlordIdempotencyKey(
    landlordId: Uuid,
    idempotencyKey: Uuid,
    context?: TransactionContext,
  ): Promise<InvoiceRefund | null>;

  /** Total already refunded for an invoice; 0 when none. */
  sumByInvoice(invoiceId: Uuid, context?: TransactionContext): Promise<number>;
}
