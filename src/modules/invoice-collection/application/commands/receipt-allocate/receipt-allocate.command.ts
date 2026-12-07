import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class ReceiptAllocateCommand {
  constructor(
    readonly receiptId: Uuid,
    readonly invoiceId: Uuid,
    readonly actor: AuthenticatedUser,
    readonly reason: string,
  ) {}
}
