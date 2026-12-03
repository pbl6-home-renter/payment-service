import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceStatus } from '../../domain/enums/invoice-status.enum';

/** Authorized invoice facts owned by Tenancy. Payment never takes these from a client. */
export interface InvoiceContext {
  invoiceId: Uuid;
  /** Integer VND. */
  totalAmount: number;
  invoiceStatus: InvoiceStatus;
  landlordId: Uuid;
  tenantIds: Uuid[];
}
