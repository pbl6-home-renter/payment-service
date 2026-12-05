import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class PaymentQrActorForbiddenException extends DomainException {
  constructor() {
    super('Only active users can request payment QR codes', 403, 'FORBIDDEN');
  }
}
