import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Equals,
  IsDate,
  IsIn,
  isISO8601,
  IsNotEmpty,
  IsString,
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

const DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const NOTE_MAX_LENGTH = 500;

export class ManualReceiptRecordRequestDto {
  static readonly unexpectedFieldCode = 'VALIDATION_FAILED';

  @ApiProperty({
    type: String,
    pattern: VndAmount.PATTERN.source,
    example: '1000000',
  })
  @IsString()
  amount: string;

  @ApiProperty({ enum: MANUAL_MONEY_RECEIPT_METHODS })
  @IsIn(MANUAL_MONEY_RECEIPT_METHODS)
  method: ManualMoneyReceiptMethod;

  @ApiProperty({ type: String, format: 'date-time' })
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return undefined;

    const dateTime = value.toUpperCase();
    if (
      !DATE_TIME_PATTERN.test(dateTime) ||
      !isISO8601(dateTime, { strict: true, strictSeparator: true })
    ) {
      return undefined;
    }
    return new Date(dateTime);
  })
  @IsDate()
  occurredAt: Date;

  @ApiProperty({ type: String, minLength: 1, maxLength: NOTE_MAX_LENGTH })
  @IsString()
  @IsNotEmpty()
  @MaxLength(NOTE_MAX_LENGTH)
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
      request.occurredAt,
      request.note,
      request.acknowledgedOutsideSepay ?? false,
      IdempotencyRecord.parseKey(idempotencyKey),
    );
  }
}
