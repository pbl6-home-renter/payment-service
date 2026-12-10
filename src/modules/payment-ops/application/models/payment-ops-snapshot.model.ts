import type { PaymentOpsCheckpoint } from './payment-ops-checkpoint.model';

/** Aggregated operational state; contains no payload, secret or full account number. */
export interface PaymentOpsSnapshot {
  receiptsNeedsReview: number;
  receiptsQuarantined: number;
  /** Creation time of the oldest needs_review or quarantined receipt. */
  oldestOpenReceiptAt: Date | null;
  outboxPending: number;
  outboxFailed: number;
  /** Creation time of the oldest PENDING or PROCESSING outbox message. */
  oldestPendingOutboxAt: Date | null;
  checkpoints: PaymentOpsCheckpoint[];
}
