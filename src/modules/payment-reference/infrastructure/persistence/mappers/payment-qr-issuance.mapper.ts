import { PaymentQrIssuance } from '../../../domain/entities/payment-qr-issuance.entity';
import { VndAmount } from '../../../domain/value-objects/vnd-amount.vo';
import { PaymentQrIssuanceTypeormEntity } from '../payment-qr-issuance.typeorm-entity';

export class PaymentQrIssuanceMapper {
  static toDomain(raw: PaymentQrIssuanceTypeormEntity): PaymentQrIssuance {
    return PaymentQrIssuance.reconstitute({
      id: raw.id,
      paymentReferenceId: raw.paymentReferenceId,
      receivingConnectionId: raw.receivingConnectionId,
      amount: VndAmount.of(raw.amount),
      issuedByUserId: raw.issuedByUserId,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    });
  }

  static toPersistence(
    entity: PaymentQrIssuance,
  ): PaymentQrIssuanceTypeormEntity {
    const raw = new PaymentQrIssuanceTypeormEntity();
    raw.id = entity.id;
    raw.paymentReferenceId = entity.paymentReferenceId;
    raw.receivingConnectionId = entity.receivingConnectionId;
    raw.amount = entity.amount.value;
    raw.issuedByUserId = entity.issuedByUserId;
    raw.createdAt = entity.createdAt;
    raw.updatedAt = entity.updatedAt;
    raw.isDeleted = false;
    return raw;
  }
}
