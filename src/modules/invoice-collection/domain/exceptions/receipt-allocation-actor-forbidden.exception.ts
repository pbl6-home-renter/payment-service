import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class ReceiptAllocationActorForbiddenException extends DomainException {
  constructor() {
    super(
      'Allocating a reviewed receipt requires an active landlord',
      403,
      'FORBIDDEN',
    );
  }
}
