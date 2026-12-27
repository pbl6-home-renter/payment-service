import { PGlite } from '@electric-sql/pglite';
import { DataSource } from 'typeorm';
import { TypeOrmInvoiceCollectionReadModel } from 'modules/invoice-collection/infrastructure/persistence/typeorm-invoice-collection.read-model';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

jest.setTimeout(30000);

describe('P15 batch totals on disposable PostgreSQL', () => {
  let db: PGlite;
  let reader: TypeOrmInvoiceCollectionReadModel;
  const invoice = generateUuid(),
    empty = generateUuid(),
    other = generateUuid();
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(
      'CREATE TABLE receipt_ledger_entries(invoice_id uuid, amount bigint, id uuid DEFAULT gen_random_uuid(), occurred_at timestamptz DEFAULT now()); CREATE TABLE invoice_refunds(invoice_id uuid, amount bigint)',
    );
    for (const [index, amount] of [2000000, 500000, -200000].entries())
      await db.query(
        'INSERT INTO receipt_ledger_entries(invoice_id,amount,occurred_at) VALUES ($1,$2,$3)',
        [invoice, amount, new Date(Date.UTC(2026, 10, index + 1))],
      );
    for (const amount of [100000, 200000])
      await db.query('INSERT INTO invoice_refunds VALUES ($1,$2)', [
        invoice,
        amount,
      ]);
    await db.query('INSERT INTO receipt_ledger_entries VALUES ($1,999)', [
      other,
    ]);
    const source = {
      query: async (sql: string, args: unknown[]) =>
        (await db.query(sql, args)).rows,
    } as unknown as DataSource;
    reader = new TypeOrmInvoiceCollectionReadModel(source);
  });
  afterAll(async () => db?.close());

  it('aggregates allocations, signed adjustments and refunds separately, returning zeros for no entries', async () => {
    const rows = await reader.getBatchTotals([invoice, empty, invoice]);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        {
          invoiceId: invoice,
          collectedAmount: '2300000',
          refundedAmount: '300000',
        },
        { invoiceId: empty, collectedAmount: '0', refundedAmount: '0' },
      ]),
    );
    expect(rows.some((row) => row.invoiceId === other)).toBe(false);
    const single = await reader.getTotals(invoice);
    expect(single).toEqual({ collected: 2300000, refunded: 300000 });
  });

  it('only returns a settlement timestamp while the invoice remains fully collected', async () => {
    expect(
      (await reader.getBatchTotals([invoice], ['2100000']))[0].paidAt,
    ).toBe('2026-11-02T00:00:00.000000Z');
    expect(
      (await reader.getBatchTotals([invoice], ['2400000']))[0].paidAt,
    ).toBeNull();
  });

  it('returns no rows for an empty requested set', async () => {
    expect(await reader.getBatchTotals([])).toEqual([]);
  });
});
