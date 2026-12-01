import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** Only allocations of manual receipts accept adjustments (P14-D111). */
export class AdjustmentNotAllowedException extends DomainException {
  constructor() {
    super(
      'Only manual receipts can be adjusted',
      409,
      'ADJUSTMENT_NOT_ALLOWED',
    );
  }
}
