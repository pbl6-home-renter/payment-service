import { ApiProperty } from '@nestjs/swagger';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class InvoiceCollectionBatchItemResponseDto {
  @ApiProperty({ format: 'uuid' }) invoiceId: Uuid;
  @ApiProperty({ pattern: '^[0-9]+$', example: '2300000' })
  collectedAmount: string;
  @ApiProperty({ pattern: '^[0-9]+$', example: '300000' })
  refundedAmount: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    required: false,
  })
  paidAt?: string | null;
}
