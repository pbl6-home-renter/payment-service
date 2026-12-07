import { ApiProperty } from '@nestjs/swagger';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import type { ReceiptReviewItem } from '../../../application/ports/receipt-review-page-query.port';

export class PaymentReviewItemDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id: Uuid;

  @ApiProperty({ type: String, pattern: VndAmount.PATTERN.source })
  amount: string;

  @ApiProperty({ type: Date })
  occurredAt: Date;

  @ApiProperty({ type: String })
  bankCode: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Sanitized transfer description; raw provider payload is hidden',
  })
  content: string | null;

  static fromRecord(record: ReceiptReviewItem): PaymentReviewItemDto {
    const { id, amount, occurredAt, bankCode, content } = record;
    return Object.assign(new PaymentReviewItemDto(), {
      id,
      amount,
      occurredAt: new Date(occurredAt),
      bankCode,
      content,
    });
  }
}
