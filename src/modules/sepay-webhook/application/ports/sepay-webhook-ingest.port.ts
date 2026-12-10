import type { SepayWebhookIngestResult } from '../models/sepay-webhook-ingest-result.model';

export interface SepayWebhookIncomingTransfer {
  readonly id: number;
  readonly gateway: string;
  readonly accountNumber: string;
  readonly transferType: 'in';
  readonly transferAmount: number;
  readonly code?: string | null;
  readonly referenceCode?: string;
  readonly transactionDate?: string;
  readonly content?: string;
}

export interface SepayWebhookIngestPort {
  /** Resolve only after committing the receipt or finding a durable duplicate. */
  ingest(
    transfer: SepayWebhookIncomingTransfer,
  ): Promise<SepayWebhookIngestResult>;
}
