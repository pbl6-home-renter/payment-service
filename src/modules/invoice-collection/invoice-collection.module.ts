import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { InvoiceContextModule } from 'modules/invoice-context/invoice-context.module';
import { InvoiceRefundModule } from 'modules/invoice-refund/invoice-refund.module';
import { MoneyReceiptModule } from 'modules/money-receipt/money-receipt.module';
import { OutboxModule } from 'modules/outbox/outbox.module';
import { PaymentNotificationOutboxAdapter } from './infrastructure/messaging/payment-notification-outbox.adapter';
import { PaymentReferenceModule } from 'modules/payment-reference/payment-reference.module';
import { ReceiptLedgerModule } from 'modules/receipt-ledger/receipt-ledger.module';
import { ReceivingConnectionModule } from 'modules/receiving-connection/receiving-connection.module';
import { InvoiceVoidCompleteCommandHandler } from './application/commands/invoice-void-complete/invoice-void-complete.command.handler';
import { InvoiceVoidReserveCommandHandler } from './application/commands/invoice-void-reserve/invoice-void-reserve.command.handler';
import { InvoiceVoidRecoveryHandler } from './application/invoice-void-recovery/invoice-void-recovery.handler';
import { InvoiceVoidRecoveryScheduler } from './infrastructure/scheduler/invoice-void-recovery.scheduler';
import { InvoiceVoidInternalController } from './presentation/http/controllers/invoice-void-internal.controller';
import { ExcessRefundRecordCommandHandler } from './application/commands/excess-refund-record/excess-refund-record.command.handler';
import { ManualAdjustmentRecordCommandHandler } from './application/commands/manual-adjustment-record/manual-adjustment-record.command.handler';
import { ManualReceiptRecordCommandHandler } from './application/commands/manual-receipt-record/manual-receipt-record.command.handler';
import { SepayReceiptAllocateCommandHandler } from './application/commands/sepay-receipt-allocate/sepay-receipt-allocate.command.handler';
import { InvoiceHistoryGetQueryHandler } from './application/queries/invoice-history-get/invoice-history-get.query.handler';
import { InvoiceSummaryGetQueryHandler } from './application/queries/invoice-summary-get/invoice-summary-get.query.handler';
import { ReceiptReviewListQueryHandler } from './application/queries/receipt-review-list/receipt-review-list.query.handler';
import { TypeOrmReceiptReviewPageQuery } from './infrastructure/persistence/receipt-review-page-query';
import { TypeOrmInvoiceCollectionReadModel } from './infrastructure/persistence/typeorm-invoice-collection.read-model';
import { INVOICE_COLLECTION_DI_TOKEN } from './invoice-collection.di-token';
import { InvoiceCollectionController } from './presentation/http/controllers/invoice-collection.controller';
import { InvoiceRefundController } from './presentation/http/controllers/invoice-refund.controller';
import { ManualAdjustmentController } from './presentation/http/controllers/manual-adjustment.controller';
import { ManualReceiptController } from './presentation/http/controllers/manual-receipt.controller';
import { ReceiptReviewController } from './presentation/http/controllers/receipt-review.controller';
import { ReceiptAllocateCommandHandler } from './application/commands/receipt-allocate/receipt-allocate.command.handler';
import { INVOICE_COLLECTION_BATCH_READ } from './application/ports/invoice-collection-batch-read.port';
import { InvoiceCollectionListInternalQueryHandler } from './application/queries/invoice-collection-list-internal/invoice-collection-list-internal.query.handler';
import { InvoiceCollectionInternalController } from './presentation/http/controllers/invoice-collection-internal.controller';

@Module({
  imports: [
    OutboxModule,
    CqrsModule,
    InvoiceContextModule,
    InvoiceRefundModule,
    MoneyReceiptModule,
    PaymentReferenceModule,
    ReceiptLedgerModule,
    ReceivingConnectionModule,
  ],
  controllers: [
    InvoiceCollectionInternalController,
    InvoiceCollectionController,
    ManualReceiptController,
    ManualAdjustmentController,
    ReceiptReviewController,
    InvoiceRefundController,
    InvoiceVoidInternalController,
  ],
  providers: [
    TypeOrmInvoiceCollectionReadModel,
    {
      provide: INVOICE_COLLECTION_BATCH_READ,
      useExisting: TypeOrmInvoiceCollectionReadModel,
    },
    InvoiceCollectionListInternalQueryHandler,
    {
      provide: INVOICE_COLLECTION_DI_TOKEN.PAYMENT_NOTIFICATION_OUTBOX,
      useClass: PaymentNotificationOutboxAdapter,
    },
    {
      provide: INVOICE_COLLECTION_DI_TOKEN.READ_MODEL,
      useExisting: TypeOrmInvoiceCollectionReadModel,
    },
    {
      provide: INVOICE_COLLECTION_DI_TOKEN.RECEIPT_REVIEW_PAGE_QUERY,
      useClass: TypeOrmReceiptReviewPageQuery,
    },
    InvoiceSummaryGetQueryHandler,
    InvoiceHistoryGetQueryHandler,
    ManualReceiptRecordCommandHandler,
    ManualAdjustmentRecordCommandHandler,
    ReceiptReviewListQueryHandler,
    ReceiptAllocateCommandHandler,
    ExcessRefundRecordCommandHandler,
    SepayReceiptAllocateCommandHandler,
    InvoiceVoidReserveCommandHandler,
    InvoiceVoidCompleteCommandHandler,
    InvoiceVoidRecoveryHandler,
    InvoiceVoidRecoveryScheduler,
  ],
})
export class InvoiceCollectionModule {}
