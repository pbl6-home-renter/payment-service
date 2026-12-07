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
import { IdempotencyRecord } from 'modules/money-receipt/domain/value-objects/idempotency-record.vo';
import { SignedVndAmount } from 'modules/receipt-ledger/domain/value-objects/signed-vnd-amount.vo';
import { ManualAdjustmentRecordCommand } from '../../../application/commands/manual-adjustment-record/manual-adjustment-record.command';
import { PaymentTextLimitConstant } from '../constants/payment-text-limit.constant';

export class ManualAdjustmentRecordRequestDto {
  static readonly unexpectedFieldCode = 'VALIDATION_FAILED';

  @ApiProperty({
    type: String,
    pattern: SignedVndAmount.PATTERN.source,
    example: '-200000',
    description: 'Signed non-zero VND correction',
  })
  @IsString()
  @Matches(SignedVndAmount.PATTERN)
  delta: string;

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
    request: ManualAdjustmentRecordRequestDto,
    receiptId: Uuid,
    actor: AuthenticatedUser,
    idempotencyKey: string | undefined,
  ): ManualAdjustmentRecordCommand {
    return new ManualAdjustmentRecordCommand(
      receiptId.toLowerCase() as Uuid,
      actor,
      SignedVndAmount.parse(request.delta),
      request.reason,
      IdempotencyRecord.parseKey(idempotencyKey),
    );
  }
}
