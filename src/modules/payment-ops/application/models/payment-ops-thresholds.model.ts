export interface PaymentOpsThresholds {
  reviewMaxAgeMs: number;
  /** Increase of open review receipts between two checks that counts as a spike. */
  reviewSpike: number;
  outboxMaxAgeMs: number;
  checkpointMaxLagMs: number;
  /** False when SePay reconciliation is disabled, so checkpoints are expected to stall. */
  checkCheckpoints: boolean;
}
