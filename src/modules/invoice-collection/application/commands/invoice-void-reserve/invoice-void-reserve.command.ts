import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

/** Tenancy holds the invoice before writing `void` (P14-D111). */
export class InvoiceVoidReserveCommand {
  constructor(
    readonly invoiceId: Uuid,
    readonly landlordId: Uuid,
    readonly cancellationId: Uuid,
  ) {}
}
