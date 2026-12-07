import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  NotContains,
  ValidateIf,
} from 'class-validator';
import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import {
  MANUAL_MONEY_RECEIPT_METHODS,
  type ManualMoneyReceiptMethod,
  MoneyReceiptMethod,
} from 'modules/money-receipt/domain/enums/money-receipt-method.enum';
import { IdempotencyRecord } from 'modules/money-receipt/domain/value-objects/idempotency-record.vo';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import { ManualReceiptRecordCommand } from '../../../application/commands/manual-receipt-record/manual-receipt-record.command';
import { PaymentTextLimitConstant } from '../constants/payment-text-limit.constant';
import { IsOffsetDateTime } from '../validators/is-offset-date-time.decorator';

export class ManualReceiptRecordRequestDto {
  static readonly unexpectedFieldCode = 'VALIDATION_FAILED';

  @ApiProperty({
    type: String,
    pattern: VndAmount.PATTERN.source,
    example: '1000000',
  })
  @IsString()
  @Matches(VndAmount.PATTERN)
  amount: string;

  @ApiProperty({ enum: MANUAL_MONEY_RECEIPT_METHODS })
  @IsIn(MANUAL_MONEY_RECEIPT_METHODS)
  method: ManualMoneyReceiptMethod;

  @ApiProperty({ type: String, format: 'date-time' })
  @IsOffsetDateTime()
  occurredAt: string;

  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: PaymentTextLimitConstant.NOTE_MAX_LENGTH,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(PaymentTextLimitConstant.NOTE_MAX_LENGTH)
  @NotContains('\0')
  note: string;

  @ApiPropertyOptional({
    type: Boolean,
    enum: [true],
    description: 'Required for external_transfer',
  })
  @ValidateIf(
    (request: ManualReceiptRecordRequestDto, value: unknown) =>
      request.method === MoneyReceiptMethod.EXTERNAL_TRANSFER ||
      value !== undefined,
  )
  @Equals(true)
  acknowledgedOutsideSepay?: true;

  static toCommand(
    request: ManualReceiptRecordRequestDto,
    invoiceId: Uuid,
    actor: AuthenticatedUser,
    idempotencyKey: string | undefined,
  ): ManualReceiptRecordCommand {
    return new ManualReceiptRecordCommand(
      invoiceId.toLowerCase() as Uuid,
      actor,
      VndAmount.parse(request.amount),
      request.method,
      new Date(request.occurredAt),
      request.note,
      request.acknowledgedOutsideSepay ?? false,
      IdempotencyRecord.parseKey(idempotencyKey),
    );
  }
}
