/** Tenancy invoice status, redeclared locally (never imported from Tenancy). */
export enum InvoiceStatus {
  PENDING = 'pending',
  ISSUED = 'issued',
  /** Legacy mark-paid from P13; removed by P14-10. */
  PAID = 'paid',
  VOID = 'void',
}
