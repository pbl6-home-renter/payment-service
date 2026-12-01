import { Check, Column, Entity, Index } from 'typeorm';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { AbstractEntity } from 'shared/infrastructure/database/abstract.typeorm-entity';
import { InvoiceCollectionState } from '../../domain/enums/invoice-collection-state.enum';

@Entity('invoice_collection_locks')
@Index('UQ_invoice_collection_locks_invoice', ['invoiceId'], { unique: true })
@Index('IDX_invoice_collection_locks_state_updated', ['state', 'updatedAt'])
@Check(
  'CHK_invoice_collection_locks_cancellation',
  "state = 'open' OR cancellation_id IS NOT NULL",
)
export class InvoiceCollectionLockTypeormEntity extends AbstractEntity {
  /** Tenancy invoice UUID; no cross-database foreign key. */
  @Column({ type: 'uuid' })
  invoiceId: Uuid;

  @Column({ type: 'uuid' })
  landlordId: Uuid;

  @Column({
    type: 'enum',
    enum: InvoiceCollectionState,
    enumName: 'invoice_collection_state_enum',
  })
  state: InvoiceCollectionState;

  @Column({ type: 'uuid', nullable: true })
  cancellationId: Uuid | null;
}
