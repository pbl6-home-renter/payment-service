import { InvoiceCollectionLock } from '../../../domain/entities/invoice-collection-lock.entity';
import { InvoiceCollectionLockTypeormEntity } from '../invoice-collection-lock.typeorm-entity';

export class InvoiceCollectionLockMapper {
  static toDomain(
    raw: InvoiceCollectionLockTypeormEntity,
  ): InvoiceCollectionLock {
    return InvoiceCollectionLock.reconstitute({
      id: raw.id,
      invoiceId: raw.invoiceId,
      landlordId: raw.landlordId,
      state: raw.state,
      cancellationId: raw.cancellationId,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    });
  }

  static toPersistence(
    entity: InvoiceCollectionLock,
  ): InvoiceCollectionLockTypeormEntity {
    const raw = new InvoiceCollectionLockTypeormEntity();
    raw.id = entity.id;
    raw.invoiceId = entity.invoiceId;
    raw.landlordId = entity.landlordId;
    raw.state = entity.state;
    raw.cancellationId = entity.cancellationId;
    raw.createdAt = entity.createdAt;
    raw.updatedAt = entity.updatedAt;
    raw.isDeleted = false;
    return raw;
  }
}
