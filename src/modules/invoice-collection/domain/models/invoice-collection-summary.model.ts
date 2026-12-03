import { CollectionStatus } from '../enums/collection-status.enum';

/** Integer VND figures of one invoice; derived, never stored (P14-D111). */
export interface InvoiceCollectionSummary {
  totalAmount: number;
  /** Allocations plus adjustments; refunds are not subtracted. */
  collectedAmount: number;
  remainingAmount: number;
  /** Collected above the total that has not been refunded yet. */
  excessAmount: number;
  refundedAmount: number;
  collectionStatus: CollectionStatus;
}
