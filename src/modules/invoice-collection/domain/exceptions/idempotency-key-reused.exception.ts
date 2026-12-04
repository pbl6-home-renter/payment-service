import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class IdempotencyKeyReusedException extends DomainException {
  constructor() {
    super(
      'Idempotency-Key already used for a different request',
      409,
      'IDEMPOTENCY_KEY_REUSED',
    );
  }
}
