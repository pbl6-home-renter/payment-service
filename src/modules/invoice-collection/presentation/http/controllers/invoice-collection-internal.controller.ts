import { Controller, Get, HttpCode, HttpStatus, Query } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { ApiExcludeController } from '@nestjs/swagger';
import { InternalOnly } from 'shared/presentation/decorators/auth/internal-only.decorator';
import { ResponseCode } from 'shared/presentation/decorators/response-code.decorator';
import { InvoiceCollectionBatchItem } from '../../../application/ports/invoice-collection-batch-read.port';
import { InvoiceCollectionListInternalQuery } from '../../../application/queries/invoice-collection-list-internal/invoice-collection-list-internal.query';
import { InvoiceCollectionListInternalRequestDto } from '../requests/invoice-collection-list-internal.request.dto';
import { InvoiceCollectionBatchResponseDto } from '../responses/invoice-collection-batch.response.dto';
import { InvoiceCollectionResponseCodeConstant } from '../constants/invoice-collection-response-code.constant';

@ApiExcludeController()
@InternalOnly()
@Controller('internal/payments/invoice-collections')
export class InvoiceCollectionInternalController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ResponseCode(
    InvoiceCollectionResponseCodeConstant.INVOICE_COLLECTIONS_FETCHED,
  )
  async list(
    @Query() request: InvoiceCollectionListInternalRequestDto,
  ): Promise<InvoiceCollectionBatchResponseDto> {
    const items = await this.queries.execute<
      InvoiceCollectionListInternalQuery,
      InvoiceCollectionBatchItem[]
    >(InvoiceCollectionListInternalRequestDto.toQuery(request));
    return InvoiceCollectionBatchResponseDto.fromReadModel(items);
  }
}
