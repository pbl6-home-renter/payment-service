import { IQuery } from '@nestjs/cqrs';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class InvoiceHistoryGetQuery implements IQuery {
  constructor(
    public readonly invoiceId: Uuid,
    /** From the verified session, never from the request. */
    public readonly actorId: Uuid,
    public readonly limit: number,
    public readonly cursor?: string,
  ) {}
}
