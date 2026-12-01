import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class VoidCancellationMismatchException extends DomainException {
  constructor(cancellationId: string) {
    super(
      `Cancellation "${cancellationId}" does not hold this invoice`,
      409,
      'VOID_CANCELLATION_MISMATCH',
    );
  }
}
