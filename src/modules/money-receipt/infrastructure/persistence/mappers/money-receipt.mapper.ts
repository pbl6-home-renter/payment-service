import { MoneyReceipt } from '../../../domain/entities/money-receipt.entity';
import { IdempotencyRecord } from '../../../domain/value-objects/idempotency-record.vo';
import { SepaySourceKey } from '../../../domain/value-objects/sepay-source-key.vo';
import { VndAmount } from '../../../domain/value-objects/vnd-amount.vo';
import { MoneyReceiptTypeormEntity } from '../money-receipt.typeorm-entity';

export class MoneyReceiptMapper {
  static toDomain(raw: MoneyReceiptTypeormEntity): MoneyReceipt {
    return MoneyReceipt.reconstitute({
      id: raw.id,
      source: raw.source,
      method: raw.method,
      amount: VndAmount.of(raw.amount),
      occurredAt: raw.occurredAt,
      landlordId: raw.landlordId,
      receivingConnectionId: raw.receivingConnectionId,
      sourceKey: raw.sourceKey ? SepaySourceKey.fromValue(raw.sourceKey) : null,
      providerTransactionId: raw.providerTransactionId,
      paymentCode: raw.paymentCode,
      bankCode: raw.bankCode,
      content: raw.content,
      note: raw.note,
      rawPayload: raw.rawPayload,
      status: raw.status,
      reviewReason: raw.reviewReason,
      candidateInvoiceId: raw.candidateInvoiceId,
      idempotency:
        raw.idempotencyKey && raw.requestHash
          ? IdempotencyRecord.of(raw.idempotencyKey, raw.requestHash)
          : null,
      createdByUserId: raw.createdByUserId,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    });
  }

  static toPersistence(entity: MoneyReceipt): MoneyReceiptTypeormEntity {
    const raw = new MoneyReceiptTypeormEntity();
    raw.id = entity.id;
    raw.source = entity.source;
    raw.method = entity.method;
    raw.amount = entity.amount.value;
    raw.occurredAt = entity.occurredAt;
    raw.landlordId = entity.landlordId;
    raw.receivingConnectionId = entity.receivingConnectionId;
    raw.sourceKey = entity.sourceKey?.value ?? null;
    raw.providerTransactionId = entity.providerTransactionId;
    raw.paymentCode = entity.paymentCode;
    raw.bankCode = entity.bankCode;
    raw.content = entity.content;
    raw.note = entity.note;
    raw.rawPayload = entity.rawPayload;
    raw.status = entity.status;
    raw.reviewReason = entity.reviewReason;
    raw.candidateInvoiceId = entity.candidateInvoiceId;
    raw.idempotencyKey = entity.idempotency?.key ?? null;
    raw.requestHash = entity.idempotency?.requestHash ?? null;
    raw.createdByUserId = entity.createdByUserId;
    raw.createdAt = entity.createdAt;
    raw.updatedAt = entity.updatedAt;
    raw.isDeleted = false;
    return raw;
  }
}
