import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** A released cancellation cannot hold the invoice again; Tenancy needs a new request. */
export class VoidReservationReusedException extends DomainException {
  constructor(cancellationId: string) {
    super(
      `Cancellation "${cancellationId}" was already released`,
      409,
      'IDEMPOTENCY_KEY_REUSED',
    );
  }
}
