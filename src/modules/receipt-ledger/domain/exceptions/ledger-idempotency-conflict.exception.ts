import { DomainException } from 'shared/domain/exceptions/domain.exception';

/**
 * A concurrent request stored an adjustment with the same landlord Idempotency-Key.
 * The use case re-reads the stored entry to replay or reject it.
 */
export class LedgerIdempotencyConflictException extends DomainException {
  constructor() {
    super(
      'Idempotency-Key already used for a different request',
      409,
      'IDEMPOTENCY_KEY_REUSED',
    );
  }
}
