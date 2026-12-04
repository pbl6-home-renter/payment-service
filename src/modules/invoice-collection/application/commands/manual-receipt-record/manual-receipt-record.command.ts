import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { ManualMoneyReceiptMethod } from 'modules/money-receipt/domain/enums/money-receipt-method.enum';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';

export class ManualReceiptRecordCommand {
  constructor(
    readonly invoiceId: Uuid,
    readonly actor: AuthenticatedUser,
    readonly amount: VndAmount,
    readonly method: ManualMoneyReceiptMethod,
    readonly occurredAt: Date,
    readonly note: string,
    readonly acknowledgedOutsideSepay: boolean,
    readonly idempotencyKey: Uuid,
  ) {}
}
