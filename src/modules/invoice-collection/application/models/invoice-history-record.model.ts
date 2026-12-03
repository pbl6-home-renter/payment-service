import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceHistoryKind } from '../../domain/enums/invoice-history-kind.enum';

/** One history row; fields not used by a kind are null. */
export interface InvoiceHistoryRecord {
  /** Receipt id for `receipt`, ledger entry id for `adjustment`, refund id for `refund`. */
  id: Uuid;
  kind: InvoiceHistoryKind;
  /** Integer VND as a decimal string; signed for adjustments. */
  amount: string;
  method: string | null;
  receiptId: Uuid | null;
  reason: string | null;
  note: string | null;
  /** UTC ISO timestamp with microseconds, exactly as stored (keyset value). */
  occurredAt: string;
}
