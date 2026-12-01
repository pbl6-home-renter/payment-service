import { Column, Entity, Index } from 'typeorm';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { AbstractEntity } from 'shared/infrastructure/database/abstract.typeorm-entity';

export const PAYMENT_REFERENCE_CONSTRAINTS = {
  INVOICE: 'UQ_payment_references_invoice',
  CODE: 'UQ_payment_references_code',
} as const;

@Entity('payment_references')
@Index(PAYMENT_REFERENCE_CONSTRAINTS.INVOICE, ['invoiceId'], { unique: true })
@Index(PAYMENT_REFERENCE_CONSTRAINTS.CODE, ['code'], { unique: true })
@Index('IDX_payment_references_landlord', ['landlordId'])
export class PaymentReferenceTypeormEntity extends AbstractEntity {
  /** Tenancy invoice UUID; no cross-database foreign key. */
  @Column({ type: 'uuid' })
  invoiceId: Uuid;

  @Column({ type: 'uuid' })
  landlordId: Uuid;

  @Column({ type: 'varchar', length: 20 })
  code: string;
}
