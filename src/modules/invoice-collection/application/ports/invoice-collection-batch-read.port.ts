import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export interface InvoiceCollectionBatchItem {
  invoiceId: Uuid;
  collectedAmount: string;
  refundedAmount: string;
}

export interface InvoiceCollectionBatchReadPort {
  getBatchTotals(
    invoiceIds: readonly Uuid[],
  ): Promise<InvoiceCollectionBatchItem[]>;
}

export const INVOICE_COLLECTION_BATCH_READ = Symbol(
  'INVOICE_COLLECTION_BATCH_READ',
);
