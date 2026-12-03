import { InvoiceHistoryKind } from '../../../domain/enums/invoice-history-kind.enum';

/** Raw row of `invoiceHistorySql`. */
export interface InvoiceHistoryRow {
  id: string;
  kind: InvoiceHistoryKind;
  amount: string;
  method: string | null;
  receipt_id: string | null;
  reason: string | null;
  note: string | null;
  occurred_at_text: string;
}
