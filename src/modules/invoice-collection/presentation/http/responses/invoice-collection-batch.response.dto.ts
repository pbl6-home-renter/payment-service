import { ApiProperty } from '@nestjs/swagger';
import { InvoiceCollectionBatchItem } from '../../../application/ports/invoice-collection-batch-read.port';
import { InvoiceCollectionBatchItemResponseDto } from './invoice-collection-batch-item.response.dto';

export class InvoiceCollectionBatchResponseDto {
  @ApiProperty({ type: [InvoiceCollectionBatchItemResponseDto] })
  items: InvoiceCollectionBatchItemResponseDto[];

  static fromReadModel(
    items: InvoiceCollectionBatchItem[],
  ): InvoiceCollectionBatchResponseDto {
    return Object.assign(new InvoiceCollectionBatchResponseDto(), { items });
  }
}
