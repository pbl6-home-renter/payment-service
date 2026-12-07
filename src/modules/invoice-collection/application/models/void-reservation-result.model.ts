import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { VoidReservationStatus } from '../../domain/enums/void-reservation-status.enum';

export interface VoidReservationResult {
  reservationId: Uuid;
  status: VoidReservationStatus;
}
