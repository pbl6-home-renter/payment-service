import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { CollectionStatus } from '../enums/collection-status.enum';
import { InvoiceCollectionSummary } from '../models/invoice-collection-summary.model';

export class InvoiceCollectionCalculator {
  private constructor() {}

  static calculate(
    total: number,
    collected: number,
    refunded: number,
  ): InvoiceCollectionSummary {
    assertVnd('total', total);
    assertVnd('collected', collected);
    assertVnd('refunded', refunded);

    return {
      totalAmount: total,
      collectedAmount: collected,
      remainingAmount: Math.max(total - collected, 0),
      excessAmount: Math.max(collected - total - refunded, 0),
      refundedAmount: refunded,
      collectionStatus: statusOf(total, collected),
    };
  }
}

/** `paid` is checked first so a legacy 0 VND invoice reads as paid (P14-D113). */
function statusOf(total: number, collected: number): CollectionStatus {
  if (collected >= total) return CollectionStatus.PAID;
  if (collected === 0) return CollectionStatus.UNPAID;
  return CollectionStatus.PARTIAL;
}

function assertVnd(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ValidationException(
      `${name} must be a non-negative integer VND amount`,
    );
  }
}
