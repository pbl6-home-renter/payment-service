import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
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

  @IsOptional()
  @IsString()
  @MaxLength(1499)
  invoiceFaceValues?: string;

  static toQuery(
    request: InvoiceCollectionListInternalRequestDto,
  ): InvoiceCollectionListInternalQuery {
    const ids = InvoiceCollectionBatchIds.create(request.invoiceIds).value;
    const values = request.invoiceFaceValues?.split(',');
    if (
      values &&
      (values.length !== ids.length ||
        request.invoiceIds.split(',').length !== ids.length ||
        !values.every((value) => /^[0-9]{1,14}$/.test(value)))
    ) {
      throw new ValidationException(
        'Invoice face values must match unique invoice IDs in order',
      );
    }
    return new InvoiceCollectionListInternalQuery(ids, values);
  }
}
