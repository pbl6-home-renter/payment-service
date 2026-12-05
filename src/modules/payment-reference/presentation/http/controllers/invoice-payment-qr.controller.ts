import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiSuccessResponse } from 'shared/presentation/decorators/api-success-response.decorator';
import { Roles } from 'shared/presentation/decorators/auth/access-control.decorators';
import { CurrentUser } from 'shared/presentation/decorators/auth/current-user.decorator';
import { ResponseCode } from 'shared/presentation/decorators/response-code.decorator';
import { InvoicePaymentQrCreateCommand } from '../../../application/commands/invoice-payment-qr-create/invoice-payment-qr-create.command';
import type { InvoicePaymentQrResult } from '../../../application/models/invoice-payment-qr.model';
import { PaymentReferenceResponseCodeConstant } from '../constants/payment-reference-response-code.constant';
import { InvoicePaymentQrResponseDto } from '../responses/invoice-payment-qr.response.dto';

@ApiTags('Billing')
@ApiBearerAuth()
@Controller('payments/invoices/:invoiceId')
@Roles(UserRole.LANDLORD, UserRole.TENANT)
export class InvoicePaymentQrController {
  constructor(private readonly commandBus: CommandBus) {}

  @Get('qr')
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  @ResponseCode(PaymentReferenceResponseCodeConstant.PAYMENT_QR_FETCHED)
  @ApiOperation({
    operationId: 'getInvoicePaymentQr',
    summary: "Create or refresh an invoice's SePay Test Mode VietQR",
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'UNAUTHORIZED' })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'ACCOUNT_LOCKED or FORBIDDEN',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'INVOICE_NOT_FOUND',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'INVOICE_NOT_ISSUED, INVOICE_FULLY_PAID, INVOICE_PAYMENT_CLOSING, or PAYMENT_ACCOUNT_NOT_CONFIGURED',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'DEPENDENCY_UNAVAILABLE',
  })
  @ApiSuccessResponse({
    code: PaymentReferenceResponseCodeConstant.PAYMENT_QR_FETCHED,
    dataDto: InvoicePaymentQrResponseDto,
  })
  async getQr(
    @Param('invoiceId', ParseUUIDPipe) invoiceId: Uuid,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<InvoicePaymentQrResponseDto> {
    const qr = await this.commandBus.execute<
      InvoicePaymentQrCreateCommand,
      InvoicePaymentQrResult
    >(new InvoicePaymentQrCreateCommand(invoiceId, actor));
    return InvoicePaymentQrResponseDto.fromResult(qr);
  }
}
