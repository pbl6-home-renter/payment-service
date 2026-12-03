import { ApiProperty } from '@nestjs/swagger';
import { InvoiceHistoryGetResult } from '../../../application/queries/invoice-history-get/invoice-history-get.result';
import { PaymentHistoryItemResponseDto } from './payment-history-item.response.dto';

export class PaymentHistoryResponseDto {
  @ApiProperty({ type: [PaymentHistoryItemResponseDto] })
  items: PaymentHistoryItemResponseDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor: string | null;

  static fromResult(
    result: InvoiceHistoryGetResult,
  ): PaymentHistoryResponseDto {
    return {
      items: result.items.map((item) =>
        PaymentHistoryItemResponseDto.fromRecord(item),
      ),
      nextCursor: result.nextCursor,
    };
  }
}
