import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class InvoiceFullyPaidException extends DomainException {
  constructor() {
    super('The invoice has no remaining balance', 409, 'INVOICE_FULLY_PAID');
  }
}
