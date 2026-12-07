import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** The cancellation does not hold (and never held) the invoice's collection lock. */
export class CancellationNotReservedException extends DomainException {
  constructor(cancellationId: string) {
    super(
      `Cancellation "${cancellationId}" does not hold this invoice`,
      409,
      'CANCELLATION_NOT_RESERVED',
    );
  }
}
