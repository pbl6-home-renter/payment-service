import { ApiProperty } from '@nestjs/swagger';
import type { ReceiptReviewListResult } from '../../../application/queries/receipt-review-list/receipt-review-list.result';
import { PaymentReviewItemDto } from './payment-review-item.response.dto';

export class ReceiptReviewListResponseDto {
  @ApiProperty({ type: [PaymentReviewItemDto] })
  items: PaymentReviewItemDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor: string | null;

  static fromResult(
    result: ReceiptReviewListResult,
  ): ReceiptReviewListResponseDto {
    return {
      items: result.items.map(PaymentReviewItemDto.fromRecord),
      nextCursor: result.nextCursor,
    };
  }
}
