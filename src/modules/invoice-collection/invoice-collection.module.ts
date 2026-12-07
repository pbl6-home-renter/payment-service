import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { InvoiceContextModule } from 'modules/invoice-context/invoice-context.module';
import { InvoiceRefundModule } from 'modules/invoice-refund/invoice-refund.module';
import { MoneyReceiptModule } from 'modules/money-receipt/money-receipt.module';
import { ReceiptLedgerModule } from 'modules/receipt-ledger/receipt-ledger.module';
import { ExcessRefundRecordCommandHandler } from './application/commands/excess-refund-record/excess-refund-record.command.handler';
import { ManualAdjustmentRecordCommandHandler } from './application/commands/manual-adjustment-record/manual-adjustment-record.command.handler';
import { ManualReceiptRecordCommandHandler } from './application/commands/manual-receipt-record/manual-receipt-record.command.handler';
import { InvoiceHistoryGetQueryHandler } from './application/queries/invoice-history-get/invoice-history-get.query.handler';
import { InvoiceSummaryGetQueryHandler } from './application/queries/invoice-summary-get/invoice-summary-get.query.handler';
import { TypeOrmInvoiceCollectionReadModel } from './infrastructure/persistence/typeorm-invoice-collection.read-model';
import { INVOICE_COLLECTION_DI_TOKEN } from './invoice-collection.di-token';
import { InvoiceCollectionController } from './presentation/http/controllers/invoice-collection.controller';
import { InvoiceRefundController } from './presentation/http/controllers/invoice-refund.controller';
import { ManualAdjustmentController } from './presentation/http/controllers/manual-adjustment.controller';
import { ManualReceiptController } from './presentation/http/controllers/manual-receipt.controller';

@Module({
  imports: [
    CqrsModule,
    InvoiceContextModule,
    InvoiceRefundModule,
    MoneyReceiptModule,
    ReceiptLedgerModule,
  ],
  controllers: [
    InvoiceCollectionController,
    ManualReceiptController,
    ManualAdjustmentController,
    InvoiceRefundController,
  ],
  providers: [
    {
      provide: INVOICE_COLLECTION_DI_TOKEN.READ_MODEL,
      useClass: TypeOrmInvoiceCollectionReadModel,
    },
    InvoiceSummaryGetQueryHandler,
    InvoiceHistoryGetQueryHandler,
    ManualReceiptRecordCommandHandler,
    ManualAdjustmentRecordCommandHandler,
    ExcessRefundRecordCommandHandler,
  ],
})
export class InvoiceCollectionModule {}
