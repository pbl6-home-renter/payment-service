import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { VndAmount } from 'modules/invoice-refund/domain/value-objects/vnd-amount.vo';

export class ExcessRefundRecordCommand {
  constructor(
    readonly invoiceId: Uuid,
    readonly actor: AuthenticatedUser,
    readonly amount: VndAmount,
    readonly occurredAt: Date,
    readonly reason: string,
    readonly idempotencyKey: Uuid,
  ) {}
}
