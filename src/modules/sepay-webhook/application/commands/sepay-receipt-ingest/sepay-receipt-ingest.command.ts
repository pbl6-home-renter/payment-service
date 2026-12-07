import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import type { BankCode } from 'modules/receiving-connection/domain/value-objects/bank-code.vo';

export interface SepayIncomingReceipt {
  readonly providerTransactionId: string;
  /** API v2 account verified against the current scan. Null means unverified. */
  readonly verifiedProviderAccountId?: Uuid | null;
  readonly bankCode: BankCode | null;
  readonly accountNumber: string | null;
  readonly bankReference: string | null;
  readonly amount: VndAmount;
  readonly occurredAt: Date | null;
  readonly paymentCode: string | null;
  readonly auditData: Record<string, unknown>;
}

/** Accepts normalized incoming transfers from either the webhook or API v2. */
export class SepayReceiptIngestCommand {
  constructor(readonly transfer: SepayIncomingReceipt) {}
}
