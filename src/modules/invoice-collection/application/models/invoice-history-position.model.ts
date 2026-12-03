import { Uuid } from 'shared/domain/value-objects/uuid.vo';

/** Keyset position: rows strictly older than `(occurredAt, id)` come next. */
export interface InvoiceHistoryPosition {
  /** UTC ISO timestamp with microseconds. */
  occurredAt: string;
  id: Uuid;
}
