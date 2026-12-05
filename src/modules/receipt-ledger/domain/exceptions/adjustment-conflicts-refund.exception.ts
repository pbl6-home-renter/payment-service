import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** A reduction would leave the invoice with less excess than was already refunded. */
export class AdjustmentConflictsRefundException extends DomainException {
  constructor() {
    super(
      'Adjustment would leave less excess than already refunded',
      409,
      'ADJUSTMENT_CONFLICTS_REFUND',
    );
  }
}
