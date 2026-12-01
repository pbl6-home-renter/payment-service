import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class InvoicePaymentClosingException extends DomainException {
  constructor() {
    super(
      'Invoice cancellation is in progress',
      409,
      'INVOICE_PAYMENT_CLOSING',
    );
  }
}
