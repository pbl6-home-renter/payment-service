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
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiSuccessResponse } from 'shared/presentation/decorators/api-success-response.decorator';
import {
  AllowLocked,
  Roles,
} from 'shared/presentation/decorators/auth/access-control.decorators';
import { CurrentUser } from 'shared/presentation/decorators/auth/current-user.decorator';
import { ResponseCode } from 'shared/presentation/decorators/response-code.decorator';
import type { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import type { ReceiptAllocateCommand } from '../../../application/commands/receipt-allocate/receipt-allocate.command';
import { ReceiptReviewListQuery } from '../../../application/queries/receipt-review-list/receipt-review-list.query';
import type { ReceiptReviewListResult } from '../../../application/queries/receipt-review-list/receipt-review-list.result';
import { InvoiceCollectionResponseCodeConstant } from '../constants/invoice-collection-response-code.constant';
import { ReceiptAllocateRequestDto } from '../requests/receipt-allocate.request.dto';
import { ReceiptReviewListRequestDto } from '../requests/receipt-review-list.request.dto';
import { PaymentReceiptResponseDto } from '../responses/payment-receipt.response.dto';
import { ReceiptReviewListResponseDto } from '../responses/receipt-review-list.response.dto';

@ApiTags('Billing')
@ApiBearerAuth()
@Controller('payments/receipts')
@Roles(UserRole.LANDLORD)
export class ReceiptReviewController {
  constructor(
    private readonly queryBus: QueryBus,
    private readonly commandBus: CommandBus,
  ) {}

  @Get('review')
  @AllowLocked()
  @HttpCode(HttpStatus.OK)
  @ResponseCode(
    InvoiceCollectionResponseCodeConstant.PAYMENT_RECEIPTS_REVIEW_FETCHED,
  )
  @ApiOperation({
    operationId: 'getPaymentReceiptsReview',
    summary: 'List unmatched SePay transactions for the owning landlord',
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'UNAUTHORIZED' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'FORBIDDEN' })
  @ApiResponse({
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    description: 'INVALID_CURSOR',
  })
  @ApiSuccessResponse({
    code: InvoiceCollectionResponseCodeConstant.PAYMENT_RECEIPTS_REVIEW_FETCHED,
    dataDto: ReceiptReviewListResponseDto,
  })
  async list(
    @Query() request: ReceiptReviewListRequestDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ReceiptReviewListResponseDto> {
    const result = await this.queryBus.execute<
      ReceiptReviewListQuery,
      ReceiptReviewListResult
    >(new ReceiptReviewListQuery(actor.id, request.limit, request.cursor));
    return ReceiptReviewListResponseDto.fromResult(result);
  }

  @Post(':receiptId/allocations')
  @HttpCode(HttpStatus.CREATED)
  @ResponseCode(InvoiceCollectionResponseCodeConstant.PAYMENT_RECEIPT_ALLOCATED)
  @ApiOperation({
    operationId: 'postReviewedReceiptAllocation',
    summary: 'Allocate an unmatched transfer to one issued invoice',
  })
  @ApiParam({ name: 'receiptId', schema: { type: 'string', format: 'uuid' } })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'UNAUTHORIZED' })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'FORBIDDEN or ACCOUNT_LOCKED',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'RECEIPT_NOT_FOUND or INVOICE_NOT_FOUND',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'RECEIPT_ALREADY_ALLOCATED, INVOICE_NOT_ISSUED, or INVOICE_PAYMENT_CLOSING',
  })
  @ApiResponse({
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    description: 'VALIDATION_FAILED',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'DEPENDENCY_UNAVAILABLE',
  })
  @ApiSuccessResponse({
    status: HttpStatus.CREATED,
    code: InvoiceCollectionResponseCodeConstant.PAYMENT_RECEIPT_ALLOCATED,
    dataDto: PaymentReceiptResponseDto,
  })
  async allocate(
    @Param(
      'receiptId',
      new ParseUUIDPipe({
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      }),
    )
    receiptId: Uuid,
    @CurrentUser() actor: AuthenticatedUser,
    @Body() request: ReceiptAllocateRequestDto,
  ): Promise<PaymentReceiptResponseDto> {
    const command = ReceiptAllocateRequestDto.toCommand(
      request,
      receiptId,
      actor,
    );
    const receipt = await this.commandBus.execute<
      ReceiptAllocateCommand,
      MoneyReceipt
    >(command);
    return PaymentReceiptResponseDto.fromDomain(receipt, command.invoiceId);
  }
}
