import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export interface InvoiceCollectionBatchItem {
  invoiceId: Uuid;
  collectedAmount: string;
  refundedAmount: string;
  paidAt?: string | null;
}

export interface InvoiceCollectionBatchReadPort {
  getBatchTotals(
    invoiceIds: readonly Uuid[],
    faceValues?: readonly string[],
  ): Promise<InvoiceCollectionBatchItem[]>;
}

export const INVOICE_COLLECTION_BATCH_READ = Symbol(
  'INVOICE_COLLECTION_BATCH_READ',
);
