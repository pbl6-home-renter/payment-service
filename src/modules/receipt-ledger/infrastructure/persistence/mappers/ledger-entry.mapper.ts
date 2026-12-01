import { LedgerEntry } from '../../../domain/entities/ledger-entry.entity';
import { IdempotencyRecord } from '../../../domain/value-objects/idempotency-record.vo';
import { SignedVndAmount } from '../../../domain/value-objects/signed-vnd-amount.vo';
import { LedgerEntryTypeormEntity } from '../ledger-entry.typeorm-entity';

export class LedgerEntryMapper {
  static toDomain(raw: LedgerEntryTypeormEntity): LedgerEntry {
    return LedgerEntry.reconstitute({
      id: raw.id,
      receiptId: raw.receiptId,
      invoiceId: raw.invoiceId,
      landlordId: raw.landlordId,
      kind: raw.kind,
      amount: SignedVndAmount.of(raw.amount),
      allocationSource: raw.allocationSource,
      reason: raw.reason,
      actorId: raw.actorId,
      occurredAt: raw.occurredAt,
      idempotency:
        raw.idempotencyKey && raw.requestHash
          ? IdempotencyRecord.of(raw.idempotencyKey, raw.requestHash)
          : null,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    });
  }

  static toPersistence(entity: LedgerEntry): LedgerEntryTypeormEntity {
    const raw = new LedgerEntryTypeormEntity();
    raw.id = entity.id;
    raw.receiptId = entity.receiptId;
    raw.invoiceId = entity.invoiceId;
    raw.landlordId = entity.landlordId;
    raw.kind = entity.kind;
    raw.amount = entity.amount.value;
    raw.allocationSource = entity.allocationSource;
    raw.reason = entity.reason;
    raw.actorId = entity.actorId;
    raw.occurredAt = entity.occurredAt;
    raw.idempotencyKey = entity.idempotency?.key ?? null;
    raw.requestHash = entity.idempotency?.requestHash ?? null;
    raw.createdAt = entity.createdAt;
    raw.updatedAt = entity.updatedAt;
    raw.isDeleted = false;
    return raw;
  }
}
