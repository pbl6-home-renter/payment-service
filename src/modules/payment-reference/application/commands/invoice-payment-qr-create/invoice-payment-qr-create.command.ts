import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class InvoicePaymentQrCreateCommand {
  constructor(
    readonly invoiceId: Uuid,
    readonly actor: AuthenticatedUser,
  ) {}
}
