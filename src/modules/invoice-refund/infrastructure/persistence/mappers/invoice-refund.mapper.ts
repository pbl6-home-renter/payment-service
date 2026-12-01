import { InvoiceRefund } from '../../../domain/entities/invoice-refund.entity';
import { IdempotencyRecord } from '../../../domain/value-objects/idempotency-record.vo';
import { VndAmount } from '../../../domain/value-objects/vnd-amount.vo';
import { InvoiceRefundTypeormEntity } from '../invoice-refund.typeorm-entity';

export class InvoiceRefundMapper {
  static toDomain(raw: InvoiceRefundTypeormEntity): InvoiceRefund {
    return InvoiceRefund.reconstitute({
      id: raw.id,
      invoiceId: raw.invoiceId,
      landlordId: raw.landlordId,
      amount: VndAmount.of(raw.amount),
      occurredAt: raw.occurredAt,
      actorId: raw.actorId,
      reason: raw.reason,
      idempotency: IdempotencyRecord.of(raw.idempotencyKey, raw.requestHash),
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    });
  }

  static toPersistence(entity: InvoiceRefund): InvoiceRefundTypeormEntity {
    const raw = new InvoiceRefundTypeormEntity();
    raw.id = entity.id;
    raw.invoiceId = entity.invoiceId;
    raw.landlordId = entity.landlordId;
    raw.amount = entity.amount.value;
    raw.occurredAt = entity.occurredAt;
    raw.actorId = entity.actorId;
    raw.reason = entity.reason;
    raw.idempotencyKey = entity.idempotency.key;
    raw.requestHash = entity.idempotency.requestHash;
    raw.createdAt = entity.createdAt;
    raw.updatedAt = entity.updatedAt;
    raw.isDeleted = false;
    return raw;
  }
}
