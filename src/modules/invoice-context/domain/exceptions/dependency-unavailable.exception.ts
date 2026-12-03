import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** Tenancy could not confirm the invoice; Payment fails closed instead of guessing. */
export class DependencyUnavailableException extends DomainException {
  constructor() {
    super(
      'Invoice data is temporarily unavailable',
      503,
      'DEPENDENCY_UNAVAILABLE',
    );
  }
}
