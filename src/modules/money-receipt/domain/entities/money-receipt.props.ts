import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type {
  ManualMoneyReceiptMethod,
  MoneyReceiptMethod,
} from '../enums/money-receipt-method.enum';
import { MoneyReceiptReviewReason } from '../enums/money-receipt-review-reason.enum';
import { MoneyReceiptSource } from '../enums/money-receipt-source.enum';
import { MoneyReceiptStatus } from '../enums/money-receipt-status.enum';
import { IdempotencyRecord } from '../value-objects/idempotency-record.vo';
import { SepaySourceKey } from '../value-objects/sepay-source-key.vo';
import { VndAmount } from '../value-objects/vnd-amount.vo';

/** Full state of a stored money receipt, used to reconstitute it. */
export interface MoneyReceiptProps {
  id: Uuid;
  source: MoneyReceiptSource;
  method: MoneyReceiptMethod;
  /** Actually received amount. */
  amount: VndAmount;
  /** When the money moved (bank time, or the time the landlord declares). */
  occurredAt: Date;
  landlordId: Uuid | null;
  receivingConnectionId: Uuid | null;
  /** Cross-channel identity shared by webhook and API v2 (SePay only). */
  sourceKey: SepaySourceKey | null;
  providerTransactionId: string | null;
  paymentCode: string | null;
  bankCode: string | null;
  /** Sanitized transfer description; safe to show the owning landlord. */
  content: string | null;
  note: string | null;
  /** Raw provider payload for internal audit only; never returned by public APIs. */
  rawPayload: Record<string, unknown> | null;
  status: MoneyReceiptStatus;
  reviewReason: MoneyReceiptReviewReason | null;
  /** Invoice matched while its cancellation was reserved; re-allocated if it stays issued. */
  candidateInvoiceId: Uuid | null;
  /** Manual receipts only. */
  idempotency: IdempotencyRecord | null;
  createdByUserId: Uuid | null;
  createdAt: Date;
  updatedAt: Date;
}

export type SepayReceiptQuarantineReason =
  | MoneyReceiptReviewReason.UNKNOWN_ACCOUNT
  | MoneyReceiptReviewReason.MISSING_SOURCE_KEY
  | MoneyReceiptReviewReason.AMBIGUOUS;

export interface RecordSepayReceiptProps {
  providerTransactionId: string;
  providerAccountId?: string | null;
  bankReference?: string | null;
  amount: VndAmount;
  occurredAt: Date;
  paymentCode?: string | null;
  bankCode?: string | null;
  content?: string | null;
  rawPayload?: Record<string, unknown> | null;
  /** Resolved from the tracked receiving connection, when known. */
  landlordId?: Uuid | null;
  receivingConnectionId?: Uuid | null;
  quarantineReason?: SepayReceiptQuarantineReason;
}

export interface RecordManualReceiptProps {
  landlordId: Uuid;
  method: ManualMoneyReceiptMethod | MoneyReceiptMethod.MANUAL_UNSPECIFIED;
  amount: VndAmount;
  occurredAt: Date;
  note?: string | null;
  idempotency: IdempotencyRecord;
  createdByUserId: Uuid;
}
