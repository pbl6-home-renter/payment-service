import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { InvoiceContextModule } from 'modules/invoice-context/invoice-context.module';
import { InvoiceHistoryGetQueryHandler } from './application/queries/invoice-history-get/invoice-history-get.query.handler';
import { InvoiceSummaryGetQueryHandler } from './application/queries/invoice-summary-get/invoice-summary-get.query.handler';
import { TypeOrmInvoiceCollectionReadModel } from './infrastructure/persistence/typeorm-invoice-collection.read-model';
import { INVOICE_COLLECTION_DI_TOKEN } from './invoice-collection.di-token';
import { InvoiceCollectionController } from './presentation/http/controllers/invoice-collection.controller';

/** Summary and history read APIs over the ledger (P14-03g). */
@Module({
  imports: [CqrsModule, InvoiceContextModule],
  controllers: [InvoiceCollectionController],
  providers: [
    {
      provide: INVOICE_COLLECTION_DI_TOKEN.READ_MODEL,
      useClass: TypeOrmInvoiceCollectionReadModel,
    },
    InvoiceSummaryGetQueryHandler,
    InvoiceHistoryGetQueryHandler,
  ],
})
export class InvoiceCollectionModule {}
