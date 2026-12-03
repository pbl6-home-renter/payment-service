import { InvoiceHistoryCursor } from 'modules/invoice-collection/application/queries/invoice-history-get/invoice-history.cursor';
import { CursorInvalidException } from 'shared/domain/exceptions/cursor-invalid.exception';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

const ID = '3f2b8c1e-6a4d-4e8b-9c2a-1b2c3d4e5f60' as Uuid;

describe('InvoiceHistoryCursor', () => {
  it('round-trips the keyset with microseconds intact', () => {
    const position = { occurredAt: '2026-12-02T08:00:00.123456Z', id: ID };

    expect(
      InvoiceHistoryCursor.decode(InvoiceHistoryCursor.encode(position)),
    ).toEqual(position);
  });

  it('normalizes the id to lower case', () => {
    const cursor = InvoiceHistoryCursor.encode({
      occurredAt: '2026-12-02T08:00:00.000001Z',
      id: ID.toUpperCase() as Uuid,
    });

    expect(InvoiceHistoryCursor.decode(cursor).id).toBe(ID);
  });

  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');

  it.each([
    ['not base64 json', '%%%'],
    [
      'wrong version',
      encode({ v: 2, t: '2026-12-02T08:00:00.123456Z', id: ID }),
    ],
    [
      'millisecond timestamp',
      encode({ v: 1, t: '2026-12-02T08:00:00.123Z', id: ID }),
    ],
    [
      'impossible date',
      encode({ v: 1, t: '2026-13-45T08:00:00.123456Z', id: ID }),
    ],
    ['bad id', encode({ v: 1, t: '2026-12-02T08:00:00.123456Z', id: 'x' })],
    [
      'sql in id',
      encode({ v: 1, t: '2026-12-02T08:00:00.123456Z', id: "' OR 1=1 --" }),
    ],
  ])('rejects %s', (_name, cursor) => {
    expect(() => InvoiceHistoryCursor.decode(cursor)).toThrow(
      CursorInvalidException,
    );
  });
});
