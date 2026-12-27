import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { ApiExcludeController } from '@nestjs/swagger';
import { InternalOnly } from 'shared/presentation/decorators/auth/internal-only.decorator';
import { ResponseCode } from 'shared/presentation/decorators/response-code.decorator';
import { IsUuid } from 'shared/presentation/validators/is-uuid.decorator';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IsDefined } from 'class-validator';
import { ManualReceiptRecordCommandHandler } from '../../../application/commands/manual-receipt-record/manual-receipt-record.command.handler';
import { InvoiceCollectionBatchItem } from '../../../application/ports/invoice-collection-batch-read.port';
import { InvoiceCollectionListInternalQuery } from '../../../application/queries/invoice-collection-list-internal/invoice-collection-list-internal.query';
import { InvoiceCollectionListInternalRequestDto } from '../requests/invoice-collection-list-internal.request.dto';
import { InvoiceCollectionBatchResponseDto } from '../responses/invoice-collection-batch.response.dto';
import { InvoiceCollectionResponseCodeConstant } from '../constants/invoice-collection-response-code.constant';

class SettleInvoiceRequest {
  @IsDefined()
  @IsUuid()
  landlordId: Uuid;
}

@ApiExcludeController()
@InternalOnly()
@Controller('internal/payments/invoice-collections')
export class InvoiceCollectionInternalController {
  constructor(
    private readonly queries: QueryBus,
    private readonly receipts: ManualReceiptRecordCommandHandler,
  ) {}

  @Post(':invoiceId/settle-remainder')
  @HttpCode(HttpStatus.NO_CONTENT)
  async settle(
    @Param('invoiceId', ParseUUIDPipe) invoiceId: Uuid,
    @Body() request: SettleInvoiceRequest,
  ): Promise<void> {
    await this.receipts.settleRemainder(invoiceId, request.landlordId);
  }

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
