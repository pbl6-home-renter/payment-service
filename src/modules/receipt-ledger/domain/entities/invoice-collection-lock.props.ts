import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceCollectionState } from '../enums/invoice-collection-state.enum';

/**
 * Full state of an invoice collection lock. `updatedAt` is when the current state
 * began (e.g. how long a cancellation has been pending, for the recovery worker).
 */
export interface InvoiceCollectionLockProps {
  id: Uuid;
  /** Tenancy invoice UUID. */
  invoiceId: Uuid;
  landlordId: Uuid;
  state: InvoiceCollectionState;
  /** Tenancy cancellation request holding (or last holding) the invoice. */
  cancellationId: Uuid | null;
  createdAt: Date;
  updatedAt: Date;
}
