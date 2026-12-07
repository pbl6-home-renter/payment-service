import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDefined } from 'class-validator';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IsUuid } from 'shared/presentation/validators/is-uuid.decorator';
import { InvoiceVoidReserveCommand } from '../../../application/commands/invoice-void-reserve/invoice-void-reserve.command';

const toLowerCase = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.toLowerCase() : value;

export class VoidReservationRequestDto {
  static readonly unexpectedFieldCode = 'VALIDATION_FAILED';

  @ApiProperty({ type: String, format: 'uuid' })
  @Transform(toLowerCase)
  @IsDefined()
  @IsUuid('VALIDATION_FAILED')
  landlordId: Uuid;

  @ApiProperty({ type: String, format: 'uuid' })
  @Transform(toLowerCase)
  @IsDefined()
  @IsUuid('VALIDATION_FAILED')
  cancellationId: Uuid;

  static toCommand(
    request: VoidReservationRequestDto,
    invoiceId: Uuid,
  ): InvoiceVoidReserveCommand {
    return new InvoiceVoidReserveCommand(
      invoiceId,
      request.landlordId,
      request.cancellationId,
    );
  }
}
