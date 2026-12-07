import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** The refund is larger than the invoice's excess that has not been refunded yet. */
export class RefundExceedsExcessException extends DomainException {
  constructor() {
    super(
      'Refund exceeds the unrefunded excess of the invoice',
      409,
      'REFUND_EXCEEDS_EXCESS',
    );
  }
}
