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
import { InvoiceRefund } from 'modules/invoice-refund/domain/entities/invoice-refund.entity';
import { ExcessRefundRecordCommand } from '../../../application/commands/excess-refund-record/excess-refund-record.command';
import { InvoiceCollectionResponseCodeConstant } from '../constants/invoice-collection-response-code.constant';
import { ExcessRefundRecordRequestDto } from '../requests/excess-refund-record.request.dto';
import { PaymentHistoryItemResponseDto } from '../responses/payment-history-item.response.dto';

@ApiTags('Billing')
@ApiBearerAuth()
@Controller('payments/invoices/:invoiceId')
@Roles(UserRole.LANDLORD)
export class InvoiceRefundController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post('refunds')
  @HttpCode(HttpStatus.CREATED)
  @ResponseCode(InvoiceCollectionResponseCodeConstant.PAYMENT_REFUND_RECORDED)
  @ApiOperation({
    operationId: 'postInvoiceExcessRefund',
    summary: 'Record an excess refund already made outside Rentify',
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
      'REFUND_EXCEEDS_EXCESS, INVOICE_NOT_ISSUED, INVOICE_PAYMENT_CLOSING, or IDEMPOTENCY_KEY_REUSED',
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
    code: InvoiceCollectionResponseCodeConstant.PAYMENT_REFUND_RECORDED,
    dataDto: PaymentHistoryItemResponseDto,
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
    @Body() request: ExcessRefundRecordRequestDto,
  ): Promise<PaymentHistoryItemResponseDto> {
    const refund = await this.commandBus.execute<
      ExcessRefundRecordCommand,
      InvoiceRefund
    >(
      ExcessRefundRecordRequestDto.toCommand(
        request,
        invoiceId,
        actor,
        idempotencyKey,
      ),
    );
    return PaymentHistoryItemResponseDto.fromRefund(refund);
  }
}
