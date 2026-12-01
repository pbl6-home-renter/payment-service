import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** A freshly generated code already belongs to another invoice; generate a new one and retry. */
export class PaymentCodeCollisionException extends DomainException {
  constructor() {
    super(
      'Generated payment code is already in use',
      409,
      'PAYMENT_CODE_COLLISION',
    );
  }
}
