import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiSuccessResponse } from 'shared/presentation/decorators/api-success-response.decorator';
import {
  AllowLocked,
  Roles,
} from 'shared/presentation/decorators/auth/access-control.decorators';
import { CurrentUser } from 'shared/presentation/decorators/auth/current-user.decorator';
import { ResponseCode } from 'shared/presentation/decorators/response-code.decorator';
import { InvoiceHistoryGetQuery } from '../../../application/queries/invoice-history-get/invoice-history-get.query';
import { InvoiceHistoryGetResult } from '../../../application/queries/invoice-history-get/invoice-history-get.result';
import { InvoiceSummaryGetQuery } from '../../../application/queries/invoice-summary-get/invoice-summary-get.query';
import { InvoiceCollectionSummary } from '../../../domain/models/invoice-collection-summary.model';
import { InvoiceCollectionResponseCodeConstant } from '../constants/invoice-collection-response-code.constant';
import { InvoiceHistoryRequestDto } from '../requests/invoice-history.request.dto';
import { InvoicePaymentSummaryResponseDto } from '../responses/invoice-payment-summary.response.dto';
import { PaymentHistoryResponseDto } from '../responses/payment-history.response.dto';

/** Read-only collection views; Tenancy decides who may see the invoice (P14-03g). */
@ApiTags('Billing')
@ApiBearerAuth()
@Controller('payments/invoices/:invoiceId')
@Roles(UserRole.LANDLORD, UserRole.TENANT)
@AllowLocked()
export class InvoiceCollectionController {
  constructor(private readonly queryBus: QueryBus) {}

  @Get('summary')
  @HttpCode(HttpStatus.OK)
  @ResponseCode(InvoiceCollectionResponseCodeConstant.PAYMENT_SUMMARY_FETCHED)
  @ApiOperation({
    operationId: 'getInvoicePaymentSummary',
    summary: 'Read invoice collection summary',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'INVOICE_NOT_FOUND',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'DEPENDENCY_UNAVAILABLE',
  })
  @ApiSuccessResponse({
    code: InvoiceCollectionResponseCodeConstant.PAYMENT_SUMMARY_FETCHED,
    dataDto: InvoicePaymentSummaryResponseDto,
  })
  async getSummary(
    @Param('invoiceId', ParseUUIDPipe) invoiceId: Uuid,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<InvoicePaymentSummaryResponseDto> {
    const summary = await this.queryBus.execute<
      InvoiceSummaryGetQuery,
      InvoiceCollectionSummary
    >(new InvoiceSummaryGetQuery(invoiceId, user.id));
    return InvoicePaymentSummaryResponseDto.fromSummary(summary);
  }

  @Get('history')
  @HttpCode(HttpStatus.OK)
  @ResponseCode(InvoiceCollectionResponseCodeConstant.PAYMENT_HISTORY_FETCHED)
  @ApiOperation({
    operationId: 'getInvoicePaymentHistory',
    summary: 'Read receipt, adjustment, and excess refund history',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'INVOICE_NOT_FOUND',
  })
  @ApiResponse({
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    description: 'INVALID_CURSOR or VALIDATION_FAILED',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'DEPENDENCY_UNAVAILABLE',
  })
  @ApiSuccessResponse({
    code: InvoiceCollectionResponseCodeConstant.PAYMENT_HISTORY_FETCHED,
    dataDto: PaymentHistoryResponseDto,
  })
  async getHistory(
    @Param('invoiceId', ParseUUIDPipe) invoiceId: Uuid,
    @Query() request: InvoiceHistoryRequestDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaymentHistoryResponseDto> {
    const result = await this.queryBus.execute<
      InvoiceHistoryGetQuery,
      InvoiceHistoryGetResult
    >(
      new InvoiceHistoryGetQuery(
        invoiceId,
        user.id,
        request.limit,
        request.cursor,
      ),
    );
    return PaymentHistoryResponseDto.fromResult(result);
  }
}
