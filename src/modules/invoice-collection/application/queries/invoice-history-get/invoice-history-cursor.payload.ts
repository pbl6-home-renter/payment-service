/** JSON inside the opaque history cursor. */
export interface InvoiceHistoryCursorPayload {
  v: 1;
  /** UTC ISO timestamp with microseconds. */
  t: string;
  id: string;
}
