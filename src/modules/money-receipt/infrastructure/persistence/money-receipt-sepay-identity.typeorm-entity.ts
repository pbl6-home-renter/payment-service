import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { MoneyReceiptTypeormEntity } from './money-receipt.typeorm-entity';

@Entity('money_receipt_sepay_identities')
export class MoneyReceiptSepayIdentityTypeormEntity {
  @PrimaryColumn({ type: 'varchar', length: 100 })
  providerTransactionId: string;

  @Column({ type: 'uuid' })
  receiptId: Uuid;

  @ManyToOne(() => MoneyReceiptTypeormEntity, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'receipt_id' })
  receipt: MoneyReceiptTypeormEntity;
}
