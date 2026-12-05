import { ApiProperty } from '@nestjs/swagger';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { ReceivingConnection } from '../../../domain/entities/receiving-connection.entity';
import { ReceivingConnectionStatus } from '../../../domain/enums/receiving-connection-status.enum';

export class PaymentReceivingAccountResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  readonly id: Uuid;

  @ApiProperty({ example: 'VCB' })
  readonly bankCode: string;

  @ApiProperty({ description: 'Visible only to the owning landlord' })
  readonly accountNumber: string;

  @ApiProperty()
  readonly accountName: string;

  @ApiProperty({ enum: [ReceivingConnectionStatus.ACTIVE] })
  readonly status: ReceivingConnectionStatus.ACTIVE;

  static fromDomain(
    connection: ReceivingConnection,
  ): PaymentReceivingAccountResponseDto {
    return Object.assign(new PaymentReceivingAccountResponseDto(), {
      id: connection.id,
      bankCode: connection.bankAccount.bankCode,
      accountNumber: connection.bankAccount.accountNumber,
      accountName: connection.bankAccount.accountName,
      status: ReceivingConnectionStatus.ACTIVE,
    } satisfies PaymentReceivingAccountResponseDto);
  }
}
