import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class InvoiceNotIssuedException extends DomainException {
  constructor() {
    super('Invoice is no longer issued', 409, 'INVOICE_NOT_ISSUED');
  }
}
