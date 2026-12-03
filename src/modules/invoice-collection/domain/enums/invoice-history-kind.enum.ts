export enum InvoiceHistoryKind {
  /** A receipt allocated to the invoice. */
  RECEIPT = 'receipt',
  /** A signed correction of a manual receipt. */
  ADJUSTMENT = 'adjustment',
  /** Excess returned to the payer outside Rentify. */
  REFUND = 'refund',
}
