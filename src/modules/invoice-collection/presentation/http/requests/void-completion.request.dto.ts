import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsDefined } from 'class-validator';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IsUuid } from 'shared/presentation/validators/is-uuid.decorator';
import { InvoiceVoidCompleteCommand } from '../../../application/commands/invoice-void-complete/invoice-void-complete.command';

export class VoidCompletionRequestDto {
  static readonly unexpectedFieldCode = 'VALIDATION_FAILED';

  @ApiProperty({ type: String, format: 'uuid' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsDefined()
  @IsUuid('VALIDATION_FAILED')
  cancellationId: Uuid;

  @ApiProperty({ type: Boolean })
  @IsDefined()
  @IsBoolean()
  succeeded: boolean;

  static toCommand(
    request: VoidCompletionRequestDto,
    invoiceId: Uuid,
  ): InvoiceVoidCompleteCommand {
    return new InvoiceVoidCompleteCommand(
      invoiceId,
      request.cancellationId,
      request.succeeded,
    );
  }
}
