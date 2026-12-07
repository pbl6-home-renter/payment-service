import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { ApiExcludeController } from '@nestjs/swagger';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InternalOnly } from 'shared/presentation/decorators/auth/internal-only.decorator';
import { ResponseCode } from 'shared/presentation/decorators/response-code.decorator';
import type { InvoiceVoidCompleteCommand } from '../../../application/commands/invoice-void-complete/invoice-void-complete.command';
import type { InvoiceVoidReserveCommand } from '../../../application/commands/invoice-void-reserve/invoice-void-reserve.command';
import type { VoidCompletionResult } from '../../../application/models/void-completion-result.model';
import type { VoidReservationResult } from '../../../application/models/void-reservation-result.model';
import { InvoiceCollectionResponseCodeConstant } from '../constants/invoice-collection-response-code.constant';
import { VoidCompletionRequestDto } from '../requests/void-completion.request.dto';
import { VoidReservationRequestDto } from '../requests/void-reservation.request.dto';
import { VoidCompletionResponseDto } from '../responses/void-completion.response.dto';
import { VoidReservationResponseDto } from '../responses/void-reservation.response.dto';

/** Tenancy-only cancellation coordination (P14-05d); unreachable through the gateway. */
@ApiExcludeController()
@InternalOnly()
@Controller('internal/payments/invoices/:invoiceId')
export class InvoiceVoidInternalController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post('void-reservation')
  @HttpCode(HttpStatus.OK)
  @ResponseCode(InvoiceCollectionResponseCodeConstant.PAYMENT_VOID_RESERVED)
  async reserve(
    @Param(
      'invoiceId',
      new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
    )
    invoiceId: Uuid,
    @Body() request: VoidReservationRequestDto,
  ): Promise<VoidReservationResponseDto> {
    const result = await this.commandBus.execute<
      InvoiceVoidReserveCommand,
      VoidReservationResult
    >(VoidReservationRequestDto.toCommand(request, invoiceId));
    return VoidReservationResponseDto.fromResult(result);
  }

  @Post('void-completion')
  @HttpCode(HttpStatus.OK)
  @ResponseCode(InvoiceCollectionResponseCodeConstant.PAYMENT_VOID_COMPLETED)
  async complete(
    @Param(
      'invoiceId',
      new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
    )
    invoiceId: Uuid,
    @Body() request: VoidCompletionRequestDto,
  ): Promise<VoidCompletionResponseDto> {
    const result = await this.commandBus.execute<
      InvoiceVoidCompleteCommand,
      VoidCompletionResult
    >(VoidCompletionRequestDto.toCommand(request, invoiceId));
    return VoidCompletionResponseDto.fromResult(result);
  }
}
