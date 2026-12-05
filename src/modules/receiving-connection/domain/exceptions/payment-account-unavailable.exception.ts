import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class PaymentAccountUnavailableException extends DomainException {
  constructor() {
    super(
      'The account cannot receive payments through SePay Test Mode',
      422,
      'PAYMENT_ACCOUNT_UNAVAILABLE',
    );
  }
}
