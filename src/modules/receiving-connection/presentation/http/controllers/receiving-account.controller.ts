import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Put,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ApiBearerAuth,
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { ApiSuccessResponse } from 'shared/presentation/decorators/api-success-response.decorator';
import {
  AllowLocked,
  Roles,
} from 'shared/presentation/decorators/auth/access-control.decorators';
import { CurrentUser } from 'shared/presentation/decorators/auth/current-user.decorator';
import { ResponseCode } from 'shared/presentation/decorators/response-code.decorator';
import { ReceivingAccountSaveCommand } from '../../../application/commands/receiving-account-save/receiving-account-save.command';
import { ReceivingAccountGetQuery } from '../../../application/queries/receiving-account-get/receiving-account-get.query';
import type { ReceivingConnection } from '../../../domain/entities/receiving-connection.entity';
import { ReceivingAccountResponseCodeConstant } from '../constants/receiving-account-response-code.constant';
import { ReceivingAccountSaveRequestDto } from '../requests/receiving-account-save.request.dto';
import { PaymentReceivingAccountResponseDto } from '../responses/payment-receiving-account.response.dto';

@ApiTags('Billing')
@ApiBearerAuth()
@Controller('payments/receiving-account')
@Roles(UserRole.LANDLORD)
export class ReceivingAccountController {
  constructor(
    private readonly queryBus: QueryBus,
    private readonly commandBus: CommandBus,
  ) {}

  @Get()
  @AllowLocked()
  @HttpCode(HttpStatus.OK)
  @ResponseCode(
    ReceivingAccountResponseCodeConstant.PAYMENT_RECEIVING_ACCOUNT_FETCHED,
  )
  @ApiOperation({
    operationId: 'getPaymentReceivingAccount',
    summary: "Get the landlord's current verified receiving account",
  })
  @ApiExtraModels(PaymentReceivingAccountResponseDto)
  @ApiOkResponse({
    description: 'Current account or null when none is configured.',
    schema: {
      type: 'object',
      required: ['statusCode', 'code', 'data'],
      properties: {
        statusCode: { type: 'integer', enum: [HttpStatus.OK] },
        code: {
          type: 'string',
          enum: [
            ReceivingAccountResponseCodeConstant.PAYMENT_RECEIVING_ACCOUNT_FETCHED,
          ],
        },
        data: {
          oneOf: [
            { $ref: getSchemaPath(PaymentReceivingAccountResponseDto) },
            { type: 'object', nullable: true, enum: [null] },
          ],
        },
      },
    },
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'UNAUTHORIZED' })
  @ApiResponse({ status: HttpStatus.FORBIDDEN, description: 'FORBIDDEN' })
  async get(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaymentReceivingAccountResponseDto | null> {
    const connection = await this.queryBus.execute<
      ReceivingAccountGetQuery,
      ReceivingConnection | null
    >(new ReceivingAccountGetQuery(actor.id));
    return connection
      ? PaymentReceivingAccountResponseDto.fromDomain(connection)
      : null;
  }

  @Put()
  @HttpCode(HttpStatus.OK)
  @ResponseCode(
    ReceivingAccountResponseCodeConstant.PAYMENT_RECEIVING_ACCOUNT_SAVED,
  )
  @ApiOperation({
    operationId: 'putPaymentReceivingAccount',
    summary: 'Verify and activate one SePay Test Mode receiving account',
  })
  @ApiSuccessResponse({
    code: ReceivingAccountResponseCodeConstant.PAYMENT_RECEIVING_ACCOUNT_SAVED,
    dataDto: PaymentReceivingAccountResponseDto,
    description: 'Verified account activated.',
  })
  @ApiResponse({ status: HttpStatus.UNAUTHORIZED, description: 'UNAUTHORIZED' })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: 'FORBIDDEN or ACCOUNT_LOCKED',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'PAYMENT_ACCOUNT_ALREADY_ASSIGNED',
  })
  @ApiResponse({
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    description: 'VALIDATION_FAILED or PAYMENT_ACCOUNT_UNAVAILABLE',
  })
  @ApiResponse({
    status: HttpStatus.SERVICE_UNAVAILABLE,
    description: 'DEPENDENCY_UNAVAILABLE',
  })
  async save(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() request: ReceivingAccountSaveRequestDto,
  ): Promise<PaymentReceivingAccountResponseDto> {
    const connection = await this.commandBus.execute<
      ReceivingAccountSaveCommand,
      ReceivingConnection
    >(ReceivingAccountSaveRequestDto.toCommand(request, actor));
    return PaymentReceivingAccountResponseDto.fromDomain(connection);
  }
}
