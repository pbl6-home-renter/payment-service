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
import { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { ManualAdjustmentRecordCommand } from '../../../application/commands/manual-adjustment-record/manual-adjustment-record.command';
import { InvoiceCollectionResponseCodeConstant } from '../constants/invoice-collection-response-code.constant';
import { ManualAdjustmentRecordRequestDto } from '../requests/manual-adjustment-record.request.dto';
import { PaymentHistoryItemResponseDto } from '../responses/payment-history-item.response.dto';

@ApiTags('Billing')
@ApiBearerAuth()
@Controller('payments/manual-receipts/:receiptId')
@Roles(UserRole.LANDLORD)
export class ManualAdjustmentController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post('adjustments')
  @HttpCode(HttpStatus.CREATED)
  @ResponseCode(
    InvoiceCollectionResponseCodeConstant.PAYMENT_MANUAL_ADJUSTMENT_RECORDED,
  )
  @ApiOperation({
    operationId: 'postManualReceiptAdjustment',
    summary: 'Add a signed correction to a manual receipt',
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
    description: 'RECEIPT_NOT_FOUND',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'RECEIPT_NOT_MANUAL, ADJUSTMENT_EXCEEDS_RECEIPT, ADJUSTMENT_CONFLICTS_REFUND, INVOICE_PAYMENT_CLOSING, or IDEMPOTENCY_KEY_REUSED',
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
    code: InvoiceCollectionResponseCodeConstant.PAYMENT_MANUAL_ADJUSTMENT_RECORDED,
    dataDto: PaymentHistoryItemResponseDto,
  })
  async record(
    @Param(
      'receiptId',
      new ParseUUIDPipe({
        errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      }),
    )
    receiptId: Uuid,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
    @Body() request: ManualAdjustmentRecordRequestDto,
  ): Promise<PaymentHistoryItemResponseDto> {
    const entry = await this.commandBus.execute<
      ManualAdjustmentRecordCommand,
      LedgerEntry
    >(
      ManualAdjustmentRecordRequestDto.toCommand(
        request,
        receiptId,
        actor,
        idempotencyKey,
      ),
    );
    return PaymentHistoryItemResponseDto.fromAdjustment(entry);
  }
}
