import { Module } from '@nestjs/common';
import { TenancyInvoiceContextReader } from './infrastructure/http/tenancy-invoice-context.reader';
import { INVOICE_CONTEXT_DI_TOKEN } from './invoice-context.di-token';

/** Authorized Tenancy invoice facts for Payment use cases (P14-03g, P14-05b, P14-07a). */
@Module({
  providers: [
    {
      provide: INVOICE_CONTEXT_DI_TOKEN.READER,
      useClass: TenancyInvoiceContextReader,
    },
  ],
  exports: [INVOICE_CONTEXT_DI_TOKEN.READER],
})
export class InvoiceContextModule {}
