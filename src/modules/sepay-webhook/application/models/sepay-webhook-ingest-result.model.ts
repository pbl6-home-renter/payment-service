import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { ReceiptAllocationOutcome } from 'modules/invoice-collection/domain/enums/receipt-allocation-outcome.enum';
import type { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import type { SepayWebhookIngestOutcome } from '../enums/sepay-webhook-ingest-outcome.enum';

/** Identifiers only, so the transport can log webhook → receipt → allocation. */
export interface SepayWebhookIngestResult {
  outcome: SepayWebhookIngestOutcome;
  receiptId: Uuid;
  receiptStatus: MoneyReceiptStatus;
  /** Set when the matcher ran for this delivery. */
  allocation?: ReceiptAllocationOutcome;
}
