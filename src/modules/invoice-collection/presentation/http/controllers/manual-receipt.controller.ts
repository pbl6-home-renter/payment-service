import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiSuccessResponse } from 'shared/presentation/decorators/api-success-response.decorator';
import { Roles } from 'shared/presentation/decorators/auth/access-control.decorators';
import { CurrentUser } from 'shared/presentation/decorators/auth/current-user.decorator';
import { ResponseCode } from 'shared/presentation/decorators/response-code.decorator';
import { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { ManualReceiptRecordCommand } from '../../../application/commands/manual-receipt-record/manual-receipt-record.command';
import { InvoiceCollectionResponseCodeConstant } from '../constants/invoice-collection-response-code.constant';
import { ManualReceiptRecordRequestDto } from '../requests/manual-receipt-record.request.dto';
import { PaymentReceiptResponseDto } from '../responses/payment-receipt.response.dto';
@ApiTags('Billing')
@ApiBearerAuth()
@Controller('payments/invoices/:invoiceId')
@Roles(UserRole.LANDLORD)
export class ManualReceiptController {
  constructor(private readonly commandBus: CommandBus) {}
  @Post('manual-receipts')
  @HttpCode(HttpStatus.CREATED)
  @ResponseCode(
    InvoiceCollectionResponseCodeConstant.PAYMENT_MANUAL_RECEIPT_RECORDED,
  )
  @ApiOperation({
    operationId: 'postInvoiceManualReceipt',
    summary: 'Record money received outside the connected SePay account',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'UNAUTHORIZED' })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'FORBIDDEN or ACCOUNT_LOCKED',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'INVOICE_NOT_FOUND',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'INVOICE_NOT_ISSUED, INVOICE_PAYMENT_CLOSING, or IDEMPOTENCY_KEY_REUSED',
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
    code: InvoiceCollectionResponseCodeConstant.PAYMENT_MANUAL_RECEIPT_RECORDED,
    dataDto: PaymentReceiptResponseDto,
  })
  async record(
    @Param(
      'invoiceId',
      new ParseUUIDPipe({
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      }),
    )
    invoiceId: Uuid,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
    @Body() request: ManualReceiptRecordRequestDto,
  ): Promise<PaymentReceiptResponseDto> {
    const command = ManualReceiptRecordRequestDto.toCommand(
      request,
      invoiceId,
      actor,
      idempotencyKey,
    );
    const receipt = await this.commandBus.execute<
      ManualReceiptRecordCommand,
      MoneyReceipt
    >(command);
    return PaymentReceiptResponseDto.fromDomain(receipt, command.invoiceId);
  }
}
