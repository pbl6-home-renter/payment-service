import { InvoiceCollectionCalculator } from 'modules/invoice-collection/domain/services/invoice-collection.calculator';
import { CollectionStatus } from 'modules/invoice-collection/domain/enums/collection-status.enum';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';

const calc = InvoiceCollectionCalculator.calculate;

describe('InvoiceCollectionCalculator', () => {
  it('is unpaid before any money arrives', () => {
    expect(calc(3_000_000, 0, 0)).toEqual({
      totalAmount: 3_000_000,
      collectedAmount: 0,
      remainingAmount: 3_000_000,
      excessAmount: 0,
      refundedAmount: 0,
      collectionStatus: CollectionStatus.UNPAID,
    });
  });

  it('goes partial after 1M then paid after another 2M', () => {
    expect(calc(3_000_000, 1_000_000, 0)).toMatchObject({
      remainingAmount: 2_000_000,
      collectionStatus: CollectionStatus.PARTIAL,
    });
    expect(calc(3_000_000, 3_000_000, 0)).toMatchObject({
      remainingAmount: 0,
      excessAmount: 0,
      collectionStatus: CollectionStatus.PAID,
    });
  });

  it('shows 100k excess when 100k more is collected', () => {
    expect(calc(3_000_000, 3_100_000, 0)).toMatchObject({
      remainingAmount: 0,
      excessAmount: 100_000,
      collectionStatus: CollectionStatus.PAID,
    });
  });

  it('refunding the excess clears it but stays paid', () => {
    expect(calc(3_000_000, 3_100_000, 100_000)).toMatchObject({
      collectedAmount: 3_100_000,
      excessAmount: 0,
      refundedAmount: 100_000,
      collectionStatus: CollectionStatus.PAID,
    });
  });

  it('a negative adjustment can move paid back to partial', () => {
    // 3M collected, then a -500k adjustment: the ledger sum is 2.5M.
    expect(calc(3_000_000, 2_500_000, 0)).toMatchObject({
      remainingAmount: 500_000,
      collectionStatus: CollectionStatus.PARTIAL,
    });
  });

  it('treats a legacy 0 VND invoice as paid', () => {
    expect(calc(0, 0, 0)).toMatchObject({
      remainingAmount: 0,
      excessAmount: 0,
      collectionStatus: CollectionStatus.PAID,
    });
  });

  it.each([
    [-1, 0, 0],
    [1.5, 0, 0],
    [0, -1, 0],
    [0, 0, Number.MAX_SAFE_INTEGER + 1],
  ])('rejects invalid amounts (%p, %p, %p)', (total, collected, refunded) => {
    expect(() => calc(total, collected, refunded)).toThrow(ValidationException);
  });
});
