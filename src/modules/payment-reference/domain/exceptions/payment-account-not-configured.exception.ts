import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class PaymentAccountNotConfiguredException extends DomainException {
  constructor() {
    super(
      'The landlord has no active verified receiving account',
      409,
      'PAYMENT_ACCOUNT_NOT_CONFIGURED',
    );
  }
}
