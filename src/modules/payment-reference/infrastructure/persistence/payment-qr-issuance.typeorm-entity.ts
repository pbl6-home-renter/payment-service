import { Check, Column, Entity, ForeignKey, Index } from 'typeorm';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { AbstractEntity } from 'shared/infrastructure/database/abstract.typeorm-entity';
import { PaymentReferenceTypeormEntity } from './payment-reference.typeorm-entity';

const vndAmountTransformer = {
  to: (value: number): number => value,
  from: (value: string): number => Number(value),
};

@Entity('payment_qr_issuances')
@Index('IDX_payment_qr_issuances_reference_connection', [
  'paymentReferenceId',
  'receivingConnectionId',
])
@Index('IDX_payment_qr_issuances_connection', ['receivingConnectionId'])
@Check('CHK_payment_qr_issuances_amount', 'amount > 0')
export class PaymentQrIssuanceTypeormEntity extends AbstractEntity {
  @Column({ type: 'uuid' })
  @ForeignKey(() => PaymentReferenceTypeormEntity, 'id', {
    name: 'FK_payment_qr_issuances_reference',
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  paymentReferenceId: Uuid;

  /** receiving-connection module row; referenced by UUID only (no cross-module FK). */
  @Column({ type: 'uuid' })
  receivingConnectionId: Uuid;

  @Column({ type: 'bigint', transformer: vndAmountTransformer })
  amount: number;

  @Column({ type: 'uuid' })
  issuedByUserId: Uuid;
}
