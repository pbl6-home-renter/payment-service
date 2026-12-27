import { IQuery } from '@nestjs/cqrs';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class InvoiceCollectionListInternalQuery implements IQuery {
  constructor(
    readonly invoiceIds: readonly Uuid[],
    readonly faceValues?: readonly string[],
  ) {}
}
