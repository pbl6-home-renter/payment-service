export enum LedgerEntryKind {
  /** First and only allocation of a receipt to an invoice. */
  ALLOCATION = 'allocation',
  /** Signed correction of a manual receipt's effective amount. */
  ADJUSTMENT = 'adjustment',
}
