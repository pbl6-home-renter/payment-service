export enum SepayWebhookIngestOutcome {
  /** A new receipt was committed. */
  STORED = 'stored',
  /** The transfer was already stored; the existing receipt was returned. */
  DUPLICATE = 'duplicate',
}
