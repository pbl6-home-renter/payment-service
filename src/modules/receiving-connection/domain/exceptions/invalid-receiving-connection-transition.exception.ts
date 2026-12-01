import { DomainException } from 'shared/domain/exceptions/domain.exception';
import { ReceivingConnectionStatus } from '../enums/receiving-connection-status.enum';

export class InvalidReceivingConnectionTransitionException extends DomainException {
  constructor(
    id: string,
    from: ReceivingConnectionStatus,
    to: ReceivingConnectionStatus,
  ) {
    super(
      `Receiving connection "${id}" cannot move from ${from} to ${to}`,
      409,
      'RECEIVING_CONNECTION_INVALID_STATUS_TRANSITION',
    );
  }
}
