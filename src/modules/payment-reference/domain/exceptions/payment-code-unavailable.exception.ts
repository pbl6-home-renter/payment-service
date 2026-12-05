import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class PaymentCodeUnavailableException extends DomainException {
  constructor() {
    super('Could not allocate a payment code', 503, 'DEPENDENCY_UNAVAILABLE');
  }
}
