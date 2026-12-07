import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { SepayIncomingReceipt } from 'modules/sepay-webhook/application/commands/sepay-receipt-ingest/sepay-receipt-ingest.command';

export interface SepayTransferWindow {
  from: Date;
  through: Date;
}

export interface SepayApiV2Transfer extends Omit<
  SepayIncomingReceipt,
  'bankCode' | 'verifiedProviderAccountId'
> {
  readonly providerTransactionId: Uuid;
  providerAccountId: Uuid | null;
}

export interface SepayTransactionPage {
  ids: Uuid[];
  transfers: SepayApiV2Transfer[];
  total: number;
  hasMore: boolean;
}

export interface SepayTransactionReaderPort {
  readPage(
    providerAccountId: Uuid,
    window: SepayTransferWindow,
    page: number,
  ): Promise<SepayTransactionPage>;
}
