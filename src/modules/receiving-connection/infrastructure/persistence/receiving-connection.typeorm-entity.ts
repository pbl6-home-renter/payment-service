import { Check, Column, Entity, Index } from 'typeorm';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { AbstractEntity } from 'shared/infrastructure/database/abstract.typeorm-entity';
import { PaymentEnvironment } from '../../domain/enums/payment-environment.enum';
import { ReceivingConnectionStatus } from '../../domain/enums/receiving-connection-status.enum';

export const RECEIVING_CONNECTION_CONSTRAINTS = {
  ACTIVE_LANDLORD: 'UQ_receiving_connections_active_landlord',
  TRACKED_ACCOUNT: 'UQ_receiving_connections_tracked_account',
} as const;

@Entity('receiving_connections')
@Index(RECEIVING_CONNECTION_CONSTRAINTS.ACTIVE_LANDLORD, ['landlordId'], {
  unique: true,
  where: "status = 'active'",
})
@Index(
  RECEIVING_CONNECTION_CONSTRAINTS.TRACKED_ACCOUNT,
  ['environment', 'providerAccountId'],
  { unique: true, where: "status IN ('active', 'monitored')" },
)
// SePay webhooks carry the account number, not the provider account id.
@Index(
  'IDX_receiving_connections_tracked_account_number',
  ['environment', 'accountNumber'],
  { where: "status IN ('active', 'monitored')" },
)
@Index('IDX_receiving_connections_landlord', ['landlordId'])
@Index('IDX_receiving_connections_status_monitor_until', [
  'status',
  'monitorUntil',
])
@Check(
  'CHK_receiving_connections_monitored',
  "status <> 'monitored' OR monitor_until IS NOT NULL",
)
export class ReceivingConnectionTypeormEntity extends AbstractEntity {
  @Column({ type: 'uuid' })
  landlordId: Uuid;

  @Column({
    type: 'enum',
    enum: PaymentEnvironment,
    enumName: 'payment_environment_enum',
  })
  environment: PaymentEnvironment;

  @Column({ type: 'varchar', length: 100 })
  providerAccountId: string;

  @Column({ type: 'varchar', length: 20 })
  bankCode: string;

  @Column({ type: 'varchar', length: 50 })
  accountNumber: string;

  @Column({ type: 'varchar', length: 255 })
  accountName: string;

  @Column({
    type: 'enum',
    enum: ReceivingConnectionStatus,
    enumName: 'receiving_connection_status_enum',
  })
  status: ReceivingConnectionStatus;

  @Column({ type: 'timestamptz', nullable: true })
  monitorUntil: Date | null;
}
