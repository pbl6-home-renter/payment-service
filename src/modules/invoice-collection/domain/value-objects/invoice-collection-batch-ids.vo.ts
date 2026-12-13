import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { isValidUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

export class InvoiceCollectionBatchIds {
  static readonly MAX_IDS = 100;

  private constructor(readonly value: readonly Uuid[]) {}

  static create(raw: string): InvoiceCollectionBatchIds {
    const ids = typeof raw === 'string' ? raw.split(',') : [];
    if (
      ids.length === 0 ||
      ids.length > this.MAX_IDS ||
      ids.some((id) => !isValidUuid(id))
    ) {
      throw new ValidationException(
        'Supply between 1 and 100 comma-separated invoice UUIDs',
      );
    }
    return new InvoiceCollectionBatchIds([
      ...new Set(ids.map((id) => id.toLowerCase() as Uuid)),
    ]);
  }
}
