import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** Missing invoice or an actor without access; both look the same to the caller. */
export class InvoiceNotFoundException extends DomainException {
  constructor() {
    super('Invoice not found', 404, 'INVOICE_NOT_FOUND');
  }
}
