import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

@Entity('sepay_reconciliation_checkpoints')
export class SepayReconciliationCheckpointTypeormEntity {
  @PrimaryColumn({ type: 'varchar', length: 100 })
  providerAccountId: Uuid;

  @Column({ type: 'timestamptz' })
  coveredThrough: Date;
}
