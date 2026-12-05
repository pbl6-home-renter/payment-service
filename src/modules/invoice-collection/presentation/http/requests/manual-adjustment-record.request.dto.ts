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

const DELTA_PATTERN = /^-?[1-9][0-9]*$/;
const REASON_MAX_LENGTH = 500;

export class ManualAdjustmentRecordRequestDto {
  static readonly unexpectedFieldCode = 'VALIDATION_FAILED';

  @ApiProperty({
    type: String,
    pattern: DELTA_PATTERN.source,
    example: '-200000',
    description: 'Signed non-zero VND correction',
  })
  @IsString()
  @Matches(DELTA_PATTERN)
  delta: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: REASON_MAX_LENGTH })
  @IsString()
  @IsNotEmpty()
  @MaxLength(REASON_MAX_LENGTH)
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
      SignedVndAmount.of(Number(request.delta)),
      request.reason,
      IdempotencyRecord.parseKey(idempotencyKey),
    );
  }
}
