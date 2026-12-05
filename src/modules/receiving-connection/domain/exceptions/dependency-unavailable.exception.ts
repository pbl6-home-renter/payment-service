import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** SePay could not answer; callers must keep their current data instead of guessing. */
export class DependencyUnavailableException extends DomainException {
  constructor() {
    super('SePay is temporarily unavailable', 503, 'DEPENDENCY_UNAVAILABLE');
  }
}
