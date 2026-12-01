import { DomainException } from 'shared/domain/exceptions/domain.exception';

/** Two requests tried to activate a receiving account for the same landlord at once. */
export class ReceivingConnectionConcurrentChangeException extends DomainException {
  constructor() {
    super(
      'The receiving account was changed by another request; retry',
      409,
      'RECEIVING_CONNECTION_CONCURRENT_CHANGE',
    );
  }
}
