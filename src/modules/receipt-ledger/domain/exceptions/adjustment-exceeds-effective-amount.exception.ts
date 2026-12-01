import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class AdjustmentExceedsEffectiveAmountException extends DomainException {
  constructor() {
    super(
      'Adjustment would make the receipt amount negative',
      422,
      'ADJUSTMENT_EXCEEDS_EFFECTIVE_AMOUNT',
    );
  }
}
