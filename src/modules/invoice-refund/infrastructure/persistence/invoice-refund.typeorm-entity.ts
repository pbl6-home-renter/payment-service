import { Check, Column, Entity, Index } from 'typeorm';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { AbstractEntity } from 'shared/infrastructure/database/abstract.typeorm-entity';

const vndAmountTransformer = {
  to: (value: number): number => value,
  from: (value: string): number => Number(value),
};

@Entity('invoice_refunds')
@Index(
  'UQ_invoice_refunds_landlord_idempotency',
  ['landlordId', 'idempotencyKey'],
  { unique: true },
)
@Index('IDX_invoice_refunds_invoice_occurred', [
  'invoiceId',
  'occurredAt',
  'id',
])
@Check('CHK_invoice_refunds_amount', 'amount > 0')
@Check('CHK_invoice_refunds_reason', 'char_length(btrim(reason)) >= 1')
export class InvoiceRefundTypeormEntity extends AbstractEntity {
  /** Tenancy invoice UUID; no cross-database foreign key. */
  @Column({ type: 'uuid' })
  invoiceId: Uuid;

  @Column({ type: 'uuid' })
  landlordId: Uuid;

  @Column({ type: 'bigint', transformer: vndAmountTransformer })
  amount: number;

  @Column({ type: 'timestamptz' })
  occurredAt: Date;

  @Column({ type: 'uuid' })
  actorId: Uuid;

  @Column({ type: 'text' })
  reason: string;

  @Column({ type: 'uuid' })
  idempotencyKey: Uuid;

  @Column({ type: 'varchar', length: 64 })
  requestHash: string;
}
