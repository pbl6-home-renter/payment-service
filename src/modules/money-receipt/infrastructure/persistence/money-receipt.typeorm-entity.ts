import { Check, Column, Entity, Index } from 'typeorm';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { AbstractEntity } from 'shared/infrastructure/database/abstract.typeorm-entity';
import { MoneyReceiptMethod } from '../../domain/enums/money-receipt-method.enum';
import { MoneyReceiptReviewReason } from '../../domain/enums/money-receipt-review-reason.enum';
import { MoneyReceiptSource } from '../../domain/enums/money-receipt-source.enum';
import { MoneyReceiptStatus } from '../../domain/enums/money-receipt-status.enum';

const vndAmountTransformer = {
  to: (value: number): number => value,
  from: (value: string): number => Number(value),
};

@Entity('money_receipts')
@Index('UQ_money_receipts_source_key', ['sourceKey'], {
  unique: true,
  where: 'source_key IS NOT NULL',
})
@Index('UQ_money_receipts_provider_transaction', ['providerTransactionId'], {
  unique: true,
  where: 'provider_transaction_id IS NOT NULL',
})
@Index(
  'UQ_money_receipts_landlord_idempotency',
  ['landlordId', 'idempotencyKey'],
  {
    unique: true,
    where: 'idempotency_key IS NOT NULL',
  },
)
@Index('IDX_money_receipts_landlord_status_occurred', [
  'landlordId',
  'status',
  'occurredAt',
  'id',
])
@Index('IDX_money_receipts_candidate_invoice', ['candidateInvoiceId'], {
  where: 'candidate_invoice_id IS NOT NULL',
})
@Check('CHK_money_receipts_amount', 'amount > 0')
@Check(
  'CHK_money_receipts_source_method',
  "(source = 'sepay' AND method = 'sepay') OR (source = 'manual' AND method::text IN ('cash', 'external_transfer', 'manual_unspecified'))",
)
@Check(
  'CHK_money_receipts_sepay_fields',
  "source <> 'sepay' OR provider_transaction_id IS NOT NULL",
)
@Check(
  'CHK_money_receipts_manual_fields',
  "source <> 'manual' OR (landlord_id IS NOT NULL AND idempotency_key IS NOT NULL AND request_hash IS NOT NULL)",
)
export class MoneyReceiptTypeormEntity extends AbstractEntity {
  @Column({
    type: 'enum',
    enum: MoneyReceiptSource,
    enumName: 'money_receipt_source_enum',
  })
  source: MoneyReceiptSource;

  @Column({
    type: 'enum',
    enum: MoneyReceiptMethod,
    enumName: 'money_receipt_method_enum',
  })
  method: MoneyReceiptMethod;

  @Column({ type: 'bigint', transformer: vndAmountTransformer })
  amount: number;

  @Column({ type: 'timestamptz' })
  occurredAt: Date;

  @Column({ type: 'uuid', nullable: true })
  landlordId: Uuid | null;

  /** receiving-connection module row; referenced by UUID only (no cross-module FK). */
  @Column({ type: 'uuid', nullable: true })
  receivingConnectionId: Uuid | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  sourceKey: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  providerTransactionId: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  paymentCode: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  bankCode: string | null;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Column({ type: 'jsonb', nullable: true })
  rawPayload: Record<string, unknown> | null;

  @Column({
    type: 'enum',
    enum: MoneyReceiptStatus,
    enumName: 'money_receipt_status_enum',
  })
  status: MoneyReceiptStatus;

  @Column({
    type: 'enum',
    enum: MoneyReceiptReviewReason,
    enumName: 'money_receipt_review_reason_enum',
    nullable: true,
  })
  reviewReason: MoneyReceiptReviewReason | null;

  /** Tenancy invoice UUID; no cross-database foreign key. */
  @Column({ type: 'uuid', nullable: true })
  candidateInvoiceId: Uuid | null;

  @Column({ type: 'uuid', nullable: true })
  idempotencyKey: Uuid | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  requestHash: string | null;

  @Column({ type: 'uuid', nullable: true })
  createdByUserId: Uuid | null;
}
