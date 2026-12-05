import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { ReceivingAccountSaveCommand } from '../../../application/commands/receiving-account-save/receiving-account-save.command';

const ACCOUNT_NUMBER_PATTERN = /^[0-9]{6,20}$/;

export class ReceivingAccountSaveRequestDto {
  static readonly unexpectedFieldCode = 'VALIDATION_FAILED';

  @ApiProperty({ type: String, minLength: 1 })
  @IsString()
  @Matches(/\S/)
  bankCode: string;

  @ApiProperty({ type: String, pattern: ACCOUNT_NUMBER_PATTERN.source })
  @IsString()
  @Matches(ACCOUNT_NUMBER_PATTERN)
  accountNumber: string;

  static toCommand(
    request: ReceivingAccountSaveRequestDto,
    actor: AuthenticatedUser,
  ): ReceivingAccountSaveCommand {
    return new ReceivingAccountSaveCommand(
      actor,
      request.bankCode,
      request.accountNumber,
    );
  }
}
