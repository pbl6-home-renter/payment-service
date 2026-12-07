import { CursorInvalidException } from 'shared/domain/exceptions/cursor-invalid.exception';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceHistoryPosition } from '../../models/invoice-history-position.model';
import { InvoiceHistoryCursorPayload } from './invoice-history-cursor.payload';

// Microseconds are kept: Postgres stores them, and dropping them would repeat or skip rows.
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opaque history cursor: base64url JSON of the last row's keyset. */
export class InvoiceHistoryCursor {
  private constructor() {}

  static encode(position: InvoiceHistoryPosition): string {
    const payload: InvoiceHistoryCursorPayload = {
      v: 1,
      t: position.occurredAt,
      id: position.id,
    };
    return Buffer.from(JSON.stringify(payload)).toString('base64url');
  }

  /** Throws `CursorInvalidException` for anything this API did not issue. */
  static decode(cursor: string): InvoiceHistoryPosition {
    let payload: Partial<InvoiceHistoryCursorPayload>;
    try {
      const bytes = Buffer.from(cursor, 'base64url');
      if (bytes.toString('base64url') !== cursor) {
        throw new CursorInvalidException();
      }
      payload = JSON.parse(
        bytes.toString('utf8'),
      ) as Partial<InvoiceHistoryCursorPayload>;
    } catch {
      throw new CursorInvalidException();
    }
    if (
      payload?.v !== 1 ||
      typeof payload.t !== 'string' ||
      !TIMESTAMP.test(payload.t) ||
      Number.isNaN(Date.parse(payload.t)) ||
      new Date(payload.t).toISOString().slice(0, 23) !==
        payload.t.slice(0, 23) ||
      typeof payload.id !== 'string' ||
      !UUID.test(payload.id)
    ) {
      throw new CursorInvalidException();
    }
    return { occurredAt: payload.t, id: payload.id.toLowerCase() as Uuid };
  }
}
