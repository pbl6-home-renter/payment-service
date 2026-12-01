export enum InvoiceCollectionState {
  /** Money may be allocated. */
  OPEN = 'open',
  /** Tenancy is cancelling the invoice; incoming money is stored and held. */
  VOID_PENDING = 'void_pending',
  /** Invoice is void; held money goes to review. */
  VOIDED = 'voided',
}
