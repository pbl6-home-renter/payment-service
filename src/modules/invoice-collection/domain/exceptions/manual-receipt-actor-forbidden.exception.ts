import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class ManualReceiptActorForbiddenException extends DomainException {
  constructor() {
    super(
      'Recording a manual receipt requires an active landlord',
      403,
      'FORBIDDEN',
    );
  }
}
