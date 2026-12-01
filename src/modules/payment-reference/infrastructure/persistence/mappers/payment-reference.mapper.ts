import { PaymentReference } from '../../../domain/entities/payment-reference.entity';
import { PaymentCode } from '../../../domain/value-objects/payment-code.vo';
import { PaymentReferenceTypeormEntity } from '../payment-reference.typeorm-entity';

export class PaymentReferenceMapper {
  static toDomain(raw: PaymentReferenceTypeormEntity): PaymentReference {
    return PaymentReference.reconstitute({
      id: raw.id,
      invoiceId: raw.invoiceId,
      landlordId: raw.landlordId,
      code: PaymentCode.parse(raw.code),
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    });
  }

  static toPersistence(
    entity: PaymentReference,
  ): PaymentReferenceTypeormEntity {
    const raw = new PaymentReferenceTypeormEntity();
    raw.id = entity.id;
    raw.invoiceId = entity.invoiceId;
    raw.landlordId = entity.landlordId;
    raw.code = entity.code.value;
    raw.createdAt = entity.createdAt;
    raw.updatedAt = entity.updatedAt;
    raw.isDeleted = false;
    return raw;
  }
}
