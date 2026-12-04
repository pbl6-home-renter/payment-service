import { ApiProperty } from '@nestjs/swagger';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { MoneyReceiptMethod } from 'modules/money-receipt/domain/enums/money-receipt-method.enum';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';

export class PaymentReceiptResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: Uuid;

  @ApiProperty({ type: String, format: 'uuid' })
  invoiceId: Uuid;

  @ApiProperty({ type: String, pattern: VndAmount.PATTERN.source })
  amount: string;

  @ApiProperty({ enum: MoneyReceiptMethod })
  method: MoneyReceiptMethod;

  @ApiProperty({ type: Date })
  occurredAt: Date;

  @ApiProperty({ enum: [MoneyReceiptStatus.ALLOCATED] })
  status: MoneyReceiptStatus.ALLOCATED;

  static fromDomain(
    receipt: MoneyReceipt,
    invoiceId: Uuid,
  ): PaymentReceiptResponseDto {
    return Object.assign(new PaymentReceiptResponseDto(), {
      id: receipt.id,
      invoiceId,
      amount: String(receipt.amount.value),
      method: receipt.method,
      occurredAt: receipt.occurredAt,
      status: MoneyReceiptStatus.ALLOCATED,
    } satisfies PaymentReceiptResponseDto);
  }
}
