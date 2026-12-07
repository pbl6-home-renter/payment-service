import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';

/** Tenancy's answer for the referenced invoice. */
export interface ReceiptInvoiceFacts {
  invoiceStatus: InvoiceStatus;
  landlordId: Uuid;
}
