import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class ReceivingAccountActorForbiddenException extends DomainException {
  constructor() {
    super(
      'Saving a receiving account requires an active landlord',
      403,
      'FORBIDDEN',
    );
  }
}
