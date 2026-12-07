import { ApiProperty } from '@nestjs/swagger';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { VoidReservationResult } from '../../../application/models/void-reservation-result.model';
import { VoidReservationStatus } from '../../../domain/enums/void-reservation-status.enum';

export class VoidReservationResponseDto {
  @ApiProperty({ type: String, format: 'uuid' })
  reservationId: Uuid;

  @ApiProperty({ enum: VoidReservationStatus })
  status: VoidReservationStatus;

  static fromResult(result: VoidReservationResult): VoidReservationResponseDto {
    return { reservationId: result.reservationId, status: result.status };
  }
}
