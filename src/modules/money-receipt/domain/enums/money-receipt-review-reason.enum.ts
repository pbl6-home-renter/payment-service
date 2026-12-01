export enum MoneyReceiptReviewReason {
  UNKNOWN_CODE = 'unknown_code',
  UNKNOWN_ACCOUNT = 'unknown_account',
  INVOICE_VOID = 'invoice_void',
  /** Matched an invoice whose cancellation is in progress; held for re-allocation. */
  INVOICE_CLOSING = 'invoice_closing',
  MISSING_SOURCE_KEY = 'missing_source_key',
  AMBIGUOUS = 'ambiguous',
}
