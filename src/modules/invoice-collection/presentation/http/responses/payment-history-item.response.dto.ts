import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MoneyReceiptMethod } from 'modules/money-receipt/domain/enums/money-receipt-method.enum';
import { InvoiceHistoryRecord } from '../../../application/models/invoice-history-record.model';
import { InvoiceHistoryKind } from '../../../domain/enums/invoice-history-kind.enum';

export class PaymentHistoryItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: InvoiceHistoryKind })
  kind: InvoiceHistoryKind;

  @ApiProperty({
    description: 'Signed VND for adjustments; positive for receipts/refunds',
    example: '1000000',
  })
  amount: string;

  @ApiPropertyOptional({
    enum: MoneyReceiptMethod,
    description: 'Present for receipt items',
  })
  method?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Present for adjustment items',
  })
  receiptId?: string;

  @ApiPropertyOptional({ description: 'Present for adjustment/refund items' })
  reason?: string;

  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Present for receipt items',
  })
  note?: string | null;

  @ApiProperty({ format: 'date-time' })
  occurredAt: string;

  /** Only the fields of the item's kind: the contract sets `additionalProperties: false`. */
  static fromRecord(
    record: InvoiceHistoryRecord,
  ): PaymentHistoryItemResponseDto {
    const base = {
      id: record.id,
      kind: record.kind,
      amount: record.amount,
      occurredAt: new Date(record.occurredAt).toISOString(),
    };
    switch (record.kind) {
      case InvoiceHistoryKind.RECEIPT:
        return {
          ...base,
          method: record.method ?? undefined,
          note: record.note,
        };
      case InvoiceHistoryKind.ADJUSTMENT:
        return {
          ...base,
          receiptId: record.receiptId ?? undefined,
          reason: record.reason ?? undefined,
        };
      case InvoiceHistoryKind.REFUND:
        return { ...base, reason: record.reason ?? undefined };
    }
  }
}
