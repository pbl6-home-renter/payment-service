import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeOrmInvoiceRefundRepository } from './infrastructure/persistence/invoice-refund.repository';
import { InvoiceRefundTypeormEntity } from './infrastructure/persistence/invoice-refund.typeorm-entity';
import { INVOICE_REFUND_DI_TOKEN } from './invoice-refund.di-token';

/** Persistence of excess refunds declared by landlords (P14-03f). Use case lives in P14-07c. */
@Module({
  imports: [TypeOrmModule.forFeature([InvoiceRefundTypeormEntity])],
  providers: [
    {
      provide: INVOICE_REFUND_DI_TOKEN.REPOSITORY,
      useClass: TypeOrmInvoiceRefundRepository,
    },
  ],
  exports: [INVOICE_REFUND_DI_TOKEN.REPOSITORY],
})
export class InvoiceRefundModule {}
