import type { TransactionContext } from 'shared/domain/repositories/transaction-context';
import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import type { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';

export interface PaymentNotificationOutboxPort {
  appendReceived(
    receipt: Pick<MoneyReceipt, 'id' | 'amount' | 'occurredAt'>,
    invoice: InvoiceContext,
    context: TransactionContext,
  ): Promise<void>;
}
