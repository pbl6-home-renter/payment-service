import { DomainException } from 'shared/domain/exceptions/domain.exception';

export class SepayTransactionsUnavailableException extends DomainException {
  constructor(message = 'SePay transaction list is unavailable') {
    super(message, 503, 'DEPENDENCY_UNAVAILABLE');
  }
}
