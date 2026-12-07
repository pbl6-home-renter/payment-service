import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** The cancellation was already finalized with the opposite outcome. */
export class VoidOutcomeConflictException extends DomainException {
  constructor(cancellationId: string) {
    super(
      `Cancellation "${cancellationId}" was already finalized with a different outcome`,
      409,
      'VOID_OUTCOME_CONFLICT',
    );
  }
}
