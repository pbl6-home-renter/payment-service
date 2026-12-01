import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class InvoiceHasReceiptsException extends DomainException {
  constructor() {
    super(
      'Invoice already has collected payments and cannot be cancelled',
      409,
      'INVOICE_HAS_RECEIPTS',
    );
  }
}
