import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

/** Reconciliation progress of one monitored SePay account. */
export interface PaymentOpsCheckpoint {
  providerAccountId: Uuid;
  accountNumber: string;
  /** Checkpoint, or the connection creation time when no scan has finished yet. */
  coveredThrough: Date;
}
