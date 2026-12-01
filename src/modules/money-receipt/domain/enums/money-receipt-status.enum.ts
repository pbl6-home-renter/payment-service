export enum MoneyReceiptStatus {
  /** Stored, not allocated to an invoice; never counts as collected. */
  NEEDS_REVIEW = 'needs_review',
  /** Has its first allocation ledger entry. */
  ALLOCATED = 'allocated',
  /** No reliable source key or unknown receiving account; operations review only. */
  QUARANTINED = 'quarantined',
}
