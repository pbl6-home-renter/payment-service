import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class AdjustmentExceedsEffectiveAmountException extends DomainException {
  constructor() {
    super(
      'Adjustment would make the receipt amount negative',
      409,
      'ADJUSTMENT_EXCEEDS_RECEIPT',
    );
  }
}
