/** Threshold breaches reported by the operations monitor as `alert=`. */
export enum PaymentOpsAlert {
  /** The oldest receipt waiting for review is older than the allowed age. */
  REVIEW_STALE = 'review_stale',
  /** Receipts waiting for review grew faster than expected since the last check. */
  REVIEW_SPIKE = 'review_spike',
  /** An outbox message has been pending longer than the allowed age. */
  OUTBOX_STALE = 'outbox_stale',
  /** At least one outbox message is FAILED and blocks its aggregate. */
  OUTBOX_FAILED = 'outbox_failed',
  /** A monitored SePay account's reconciliation checkpoint stopped advancing. */
  CHECKPOINT_LAG = 'checkpoint_lag',
}
