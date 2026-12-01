import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentReference } from '../entities/payment-reference.entity';
import { PaymentCode } from '../value-objects/payment-code.vo';

export interface PaymentReferenceRepository {
  /**
   * Stores the reference unless the invoice already has one, then returns the stored
   * reference (the caller's or the concurrent winner's). Throws
   * `PaymentCodeCollisionException` when the generated code belongs to another invoice.
   */
  insertIfAbsent(
    reference: PaymentReference,
    context?: TransactionContext,
  ): Promise<PaymentReference>;

  findByInvoiceId(
    invoiceId: Uuid,
    context?: TransactionContext,
  ): Promise<PaymentReference | null>;

  findByCode(
    code: PaymentCode,
    context?: TransactionContext,
  ): Promise<PaymentReference | null>;
}
