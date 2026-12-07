import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

/** Tenancy (or the recovery worker) reports whether the cancellation committed. */
export class InvoiceVoidCompleteCommand {
  constructor(
    readonly invoiceId: Uuid,
    readonly cancellationId: Uuid,
    readonly succeeded: boolean,
  ) {}
}
