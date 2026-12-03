/** Ledger sums of one invoice, read in one snapshot. */
export interface InvoiceCollectionTotals {
  /** Sum of allocation and adjustment ledger entries. */
  collected: number;
  refunded: number;
}
