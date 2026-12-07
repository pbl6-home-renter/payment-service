export enum VoidCompletionStatus {
  /** The invoice is void; held money waits in review. */
  COMPLETED = 'completed',
  /** The cancellation failed; the invoice collects again and held money is allocated. */
  RELEASED = 'released',
}
