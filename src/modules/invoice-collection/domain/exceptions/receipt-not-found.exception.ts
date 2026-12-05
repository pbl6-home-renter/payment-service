import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** Missing receipt or one owned by another landlord; both look the same to the caller. */
export class ReceiptNotFoundException extends DomainException {
  constructor() {
    super('Receipt not found', 404, 'RECEIPT_NOT_FOUND');
  }
}
