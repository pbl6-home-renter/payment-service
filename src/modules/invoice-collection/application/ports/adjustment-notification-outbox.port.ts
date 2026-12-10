import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import type { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import type { TransactionContext } from 'shared/domain/repositories/transaction-context';

export interface AdjustmentNotificationOutboxPort {
  appendAdjusted(
    entry: Pick<LedgerEntry, 'id' | 'invoiceId' | 'amount' | 'occurredAt'>,
    invoice: InvoiceContext,
    context: TransactionContext,
  ): Promise<void>;
}
