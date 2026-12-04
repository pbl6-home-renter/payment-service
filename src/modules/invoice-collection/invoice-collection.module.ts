import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { InvoiceContextModule } from 'modules/invoice-context/invoice-context.module';
import { MoneyReceiptModule } from 'modules/money-receipt/money-receipt.module';
import { ReceiptLedgerModule } from 'modules/receipt-ledger/receipt-ledger.module';
import { ManualReceiptRecordCommandHandler } from './application/commands/manual-receipt-record/manual-receipt-record.command.handler';
import { InvoiceHistoryGetQueryHandler } from './application/queries/invoice-history-get/invoice-history-get.query.handler';
import { InvoiceSummaryGetQueryHandler } from './application/queries/invoice-summary-get/invoice-summary-get.query.handler';
import { TypeOrmInvoiceCollectionReadModel } from './infrastructure/persistence/typeorm-invoice-collection.read-model';
import { INVOICE_COLLECTION_DI_TOKEN } from './invoice-collection.di-token';
import { InvoiceCollectionController } from './presentation/http/controllers/invoice-collection.controller';
import { ManualReceiptController } from './presentation/http/controllers/manual-receipt.controller';

@Module({
  imports: [
    CqrsModule,
    InvoiceContextModule,
    MoneyReceiptModule,
    ReceiptLedgerModule,
  ],
  controllers: [InvoiceCollectionController, ManualReceiptController],
  providers: [
    {
      provide: INVOICE_COLLECTION_DI_TOKEN.READ_MODEL,
      useClass: TypeOrmInvoiceCollectionReadModel,
    },
    InvoiceSummaryGetQueryHandler,
    InvoiceHistoryGetQueryHandler,
    ManualReceiptRecordCommandHandler,
  ],
})
export class InvoiceCollectionModule {}
