import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  NotContains,
} from 'class-validator';
import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { VndAmount } from 'modules/invoice-refund/domain/value-objects/vnd-amount.vo';
import { IdempotencyRecord } from 'modules/money-receipt/domain/value-objects/idempotency-record.vo';
import { ExcessRefundRecordCommand } from '../../../application/commands/excess-refund-record/excess-refund-record.command';
import { PaymentTextLimitConstant } from '../constants/payment-text-limit.constant';
import { IsOffsetDateTime } from '../validators/is-offset-date-time.decorator';

export class ExcessRefundRecordRequestDto {
  static readonly unexpectedFieldCode = 'VALIDATION_FAILED';

  @ApiProperty({
    type: String,
    pattern: VndAmount.PATTERN.source,
    example: '100000',
    description: 'Positive VND already returned to the tenant',
  })
  @IsString()
  @Matches(VndAmount.PATTERN)
  amount: string;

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
  reason: string;

  static toCommand(
    request: ExcessRefundRecordRequestDto,
    invoiceId: Uuid,
    actor: AuthenticatedUser,
    idempotencyKey: string | undefined,
  ): ExcessRefundRecordCommand {
    return new ExcessRefundRecordCommand(
      invoiceId.toLowerCase() as Uuid,
      actor,
      VndAmount.parse(request.amount),
      new Date(request.occurredAt),
      request.reason,
      IdempotencyRecord.parseKey(idempotencyKey),
    );
  }
}
