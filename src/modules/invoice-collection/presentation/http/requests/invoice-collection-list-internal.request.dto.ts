import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { InvoiceCollectionBatchIds } from '../../../domain/value-objects/invoice-collection-batch-ids.vo';
import { InvoiceCollectionListInternalQuery } from '../../../application/queries/invoice-collection-list-internal/invoice-collection-list-internal.query';

export class InvoiceCollectionListInternalRequestDto {
  @ApiProperty({
    description: '1-100 comma-separated invoice UUIDs; duplicates are removed',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(3699)
  invoiceIds: string;

  static toQuery(
    request: InvoiceCollectionListInternalRequestDto,
  ): InvoiceCollectionListInternalQuery {
    return new InvoiceCollectionListInternalQuery(
      InvoiceCollectionBatchIds.create(request.invoiceIds).value,
    );
  }
}
