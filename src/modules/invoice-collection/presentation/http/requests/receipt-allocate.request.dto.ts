import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDefined, IsNotEmpty, IsString, NotContains } from 'class-validator';
import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IsUuid } from 'shared/presentation/validators/is-uuid.decorator';
import { ReceiptAllocateCommand } from '../../../application/commands/receipt-allocate/receipt-allocate.command';

export class ReceiptAllocateRequestDto {
  static readonly unexpectedFieldCode = 'VALIDATION_FAILED';

  @ApiProperty({ type: String, format: 'uuid' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsDefined()
  @IsUuid('VALIDATION_FAILED')
  invoiceId: Uuid;

  @ApiProperty({ type: String, minLength: 1 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @NotContains('\0')
  reason: string;

  static toCommand(
    request: ReceiptAllocateRequestDto,
    receiptId: Uuid,
    actor: AuthenticatedUser,
  ): ReceiptAllocateCommand {
    return new ReceiptAllocateCommand(
      receiptId,
      request.invoiceId,
      actor,
      request.reason,
    );
  }
}
