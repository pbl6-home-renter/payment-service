/** What the actor intends to do with an invoice; Tenancy authorizes each separately. */
export enum InvoiceAction {
  READ = 'read',
  CREATE_QR = 'create_qr',
  WRITE = 'write',
}
