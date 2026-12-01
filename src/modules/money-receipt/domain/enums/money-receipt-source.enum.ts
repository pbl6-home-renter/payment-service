export enum MoneyReceiptSource {
  /** SePay webhook or API v2 reconciliation. */
  SEPAY = 'sepay',
  /** Recorded by the landlord for money collected outside SePay. */
  MANUAL = 'manual',
}
