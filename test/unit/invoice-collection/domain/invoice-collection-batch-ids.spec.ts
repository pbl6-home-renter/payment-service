import { InvoiceCollectionBatchIds } from 'modules/invoice-collection/domain/value-objects/invoice-collection-batch-ids.vo';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

describe('P15 invoice collection batch IDs', () => {
  it('normalizes and deduplicates UUIDs', () => {
    const id = generateUuid();
    expect(
      InvoiceCollectionBatchIds.create(`${id},${id.toUpperCase()}`).value,
    ).toEqual([id]);
  });
  it.each([
    '',
    'bad',
    ',,',
    `${generateUuid()},`,
    Array.from({ length: 101 }, () => generateUuid()).join(','),
  ])('rejects empty, malformed and oversized input', (raw) => {
    expect(() => InvoiceCollectionBatchIds.create(raw)).toThrow();
  });
  it('accepts the batch size boundary', () => {
    expect(
      InvoiceCollectionBatchIds.create(
        Array.from({ length: 100 }, () => generateUuid()).join(','),
      ).value,
    ).toHaveLength(100);
  });
});
