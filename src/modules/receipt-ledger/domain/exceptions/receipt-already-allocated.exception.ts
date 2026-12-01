import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class ReceiptAlreadyAllocatedException extends DomainException {
  constructor() {
    super(
      'This receipt is already allocated to an invoice',
      409,
      'RECEIPT_ALREADY_ALLOCATED',
    );
  }
}
