import { DomainException } from 'shared/domain/exceptions/domain.exception';
import { MoneyReceiptStatus } from '../enums/money-receipt-status.enum';

export class InvalidMoneyReceiptTransitionException extends DomainException {
  constructor(id: string, from: MoneyReceiptStatus, action: string) {
    super(
      `Money receipt "${id}" in status ${from} cannot ${action}`,
      409,
      'MONEY_RECEIPT_INVALID_STATUS_TRANSITION',
    );
  }
}
