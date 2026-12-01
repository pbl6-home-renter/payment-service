import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class PaymentAccountAlreadyAssignedException extends DomainException {
  constructor() {
    super(
      'This receiving account is already connected to another landlord',
      409,
      'PAYMENT_ACCOUNT_ALREADY_ASSIGNED',
    );
  }
}
