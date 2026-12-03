/** Derived from collected vs total; never stored on the invoice (P14-D111). */
export enum CollectionStatus {
  UNPAID = 'unpaid',
  PARTIAL = 'partial',
  PAID = 'paid',
}
