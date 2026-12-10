import { DomainException } from 'shared/domain/exceptions/domain.exception';
import { SepayFailureKind } from '../enums/sepay-failure-kind.enum';

export class SepayTransactionsUnavailableException extends DomainException {
  constructor(
    readonly kind: SepayFailureKind,
    message = 'SePay transaction list is unavailable',
  ) {
    super(message, 503, 'DEPENDENCY_UNAVAILABLE');
  }
}
