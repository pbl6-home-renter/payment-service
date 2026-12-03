import { InvoiceHistoryRecord } from '../../models/invoice-history-record.model';

export interface InvoiceHistoryGetResult {
  items: InvoiceHistoryRecord[];
  /** Null on the last page. */
  nextCursor: string | null;
}
