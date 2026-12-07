export enum ReceiptAllocationOutcome {
  ALLOCATED = 'allocated',
  /** Matched an invoice whose cancellation is reserved; re-allocated if it stays issued. */
  HELD = 'held',
  NEEDS_REVIEW = 'needs_review',
  QUARANTINED = 'quarantined',
}
