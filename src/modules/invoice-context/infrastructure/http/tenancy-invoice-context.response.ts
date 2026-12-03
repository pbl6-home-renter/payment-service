/** Tenancy `GET /internal/payment/invoices/{id}` data, redeclared locally. */
export interface TenancyInvoiceContextResponse {
  invoiceId: string;
  totalAmount: string;
  invoiceStatus: string;
  landlordId: string;
  tenantIds: string[];
  tenantSnapshotAvailable: boolean;
}
