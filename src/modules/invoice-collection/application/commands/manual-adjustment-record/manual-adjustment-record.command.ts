import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { SignedVndAmount } from 'modules/receipt-ledger/domain/value-objects/signed-vnd-amount.vo';

export class ManualAdjustmentRecordCommand {
  constructor(
    readonly receiptId: Uuid,
    readonly actor: AuthenticatedUser,
    readonly delta: SignedVndAmount,
    readonly reason: string,
    readonly idempotencyKey: Uuid,
  ) {}
}
