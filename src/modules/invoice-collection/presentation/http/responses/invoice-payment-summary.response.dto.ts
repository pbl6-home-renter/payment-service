import { ApiProperty } from '@nestjs/swagger';
import { CollectionStatus } from '../../../domain/enums/collection-status.enum';
import { InvoiceCollectionSummary } from '../../../domain/models/invoice-collection-summary.model';

/** Integer VND amounts as decimal strings (P14-02). */
export class InvoicePaymentSummaryResponseDto {
  @ApiProperty({ example: '3000000' })
  totalAmount: string;

  @ApiProperty({ example: '1000000' })
  collectedAmount: string;

  @ApiProperty({ example: '2000000' })
  remainingAmount: string;

  @ApiProperty({ example: '0' })
  excessAmount: string;

  @ApiProperty({ example: '0' })
  refundedAmount: string;

  @ApiProperty({ enum: CollectionStatus, example: CollectionStatus.PARTIAL })
  collectionStatus: CollectionStatus;

  static fromSummary(
    summary: InvoiceCollectionSummary,
  ): InvoicePaymentSummaryResponseDto {
    return {
      totalAmount: String(summary.totalAmount),
      collectedAmount: String(summary.collectedAmount),
      remainingAmount: String(summary.remainingAmount),
      excessAmount: String(summary.excessAmount),
      refundedAmount: String(summary.refundedAmount),
      collectionStatus: summary.collectionStatus,
    };
  }
}
