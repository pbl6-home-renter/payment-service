/** Raw row of `INVOICE_COLLECTION_TOTALS_SQL`; bigint sums arrive as text. */
export interface InvoiceCollectionTotalsRow {
  collected: string;
  refunded: string;
}
