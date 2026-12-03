import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceCollectionTotals } from '../models/invoice-collection-totals.model';
import { InvoiceHistoryPosition } from '../models/invoice-history-position.model';
import { InvoiceHistoryRecord } from '../models/invoice-history-record.model';

/** Read side over the ledger, receipt and refund tables (CQRS query model). */
export interface InvoiceCollectionReadModel {
  /** Both sums come from one statement, so they see the same snapshot. */
  getTotals(invoiceId: Uuid): Promise<InvoiceCollectionTotals>;

  /** Newest first by `(occurredAt, id)` DESC. */
  findHistory(
    invoiceId: Uuid,
    limit: number,
    after?: InvoiceHistoryPosition,
  ): Promise<InvoiceHistoryRecord[]>;
}
