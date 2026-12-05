import { Check, Column, Entity, Index } from 'typeorm';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { AbstractEntity } from 'shared/infrastructure/database/abstract.typeorm-entity';
import { AllocationSource } from '../../domain/enums/allocation-source.enum';
import { LedgerEntryKind } from '../../domain/enums/ledger-entry-kind.enum';

const vndAmountTransformer = {
  to: (value: number): number => value,
  from: (value: string): number => Number(value),
};

export const LEDGER_ENTRY_CONSTRAINTS = {
  RECEIPT_ALLOCATION: 'UQ_receipt_ledger_entries_receipt_allocation',
  LANDLORD_IDEMPOTENCY: 'UQ_receipt_ledger_entries_landlord_idempotency',
} as const;

@Entity('receipt_ledger_entries')
@Index(LEDGER_ENTRY_CONSTRAINTS.RECEIPT_ALLOCATION, ['receiptId'], {
  unique: true,
  where: "kind = 'allocation'",
})
@Index(
  LEDGER_ENTRY_CONSTRAINTS.LANDLORD_IDEMPOTENCY,
  ['landlordId', 'idempotencyKey'],
  { unique: true, where: 'idempotency_key IS NOT NULL' },
)
@Index('IDX_receipt_ledger_entries_invoice_occurred', [
  'invoiceId',
  'occurredAt',
  'id',
])
@Index('IDX_receipt_ledger_entries_receipt', ['receiptId'])
@Check(
  'CHK_receipt_ledger_entries_allocation',
  "kind <> 'allocation' OR (amount > 0 AND allocation_source IS NOT NULL AND idempotency_key IS NULL)",
)
@Check(
  'CHK_receipt_ledger_entries_adjustment',
  "kind <> 'adjustment' OR (amount <> 0 AND allocation_source IS NULL AND reason IS NOT NULL AND actor_id IS NOT NULL AND idempotency_key IS NOT NULL AND request_hash IS NOT NULL)",
)
export class LedgerEntryTypeormEntity extends AbstractEntity {
  @Column({ type: 'uuid' })
  receiptId: Uuid;

  /** Tenancy invoice UUID; no cross-database foreign key. */
  @Column({ type: 'uuid' })
  invoiceId: Uuid;

  @Column({ type: 'uuid' })
  landlordId: Uuid;

  @Column({
    type: 'enum',
    enum: LedgerEntryKind,
    enumName: 'ledger_entry_kind_enum',
  })
  kind: LedgerEntryKind;

  @Column({ type: 'bigint', transformer: vndAmountTransformer })
  amount: number;

  @Column({
    type: 'enum',
    enum: AllocationSource,
    enumName: 'allocation_source_enum',
    nullable: true,
  })
  allocationSource: AllocationSource | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ type: 'uuid', nullable: true })
  actorId: Uuid | null;

  @Column({ type: 'timestamptz' })
  occurredAt: Date;

  @Column({ type: 'uuid', nullable: true })
  idempotencyKey: Uuid | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  requestHash: string | null;
}
