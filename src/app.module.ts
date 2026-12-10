import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { ResponseTransformInterceptor } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import { SharedModule } from 'shared/shared.module';
import { SecurityModule } from 'shared/security.module';
import { HealthModule } from 'modules/health/health.module';
import { OutboxModule } from 'modules/outbox/outbox.module';
import { ReceivingConnectionModule } from 'modules/receiving-connection/receiving-connection.module';
import { PaymentReferenceModule } from 'modules/payment-reference/payment-reference.module';
import { MoneyReceiptModule } from 'modules/money-receipt/money-receipt.module';
import { ReceiptLedgerModule } from 'modules/receipt-ledger/receipt-ledger.module';
import { InvoiceRefundModule } from 'modules/invoice-refund/invoice-refund.module';
import { InvoiceCollectionModule } from 'modules/invoice-collection/invoice-collection.module';
import { SepayWebhookModule } from 'modules/sepay-webhook/sepay-webhook.module';
import { SepayReconciliationModule } from 'modules/sepay-reconciliation/sepay-reconciliation.module';
import { PaymentOpsModule } from 'modules/payment-ops/payment-ops.module';

@Module({
  imports: [
    SharedModule,
    SecurityModule,
    OutboxModule,
    HealthModule,
    ReceivingConnectionModule,
    PaymentReferenceModule,
    MoneyReceiptModule,
    ReceiptLedgerModule,
    InvoiceRefundModule,
    InvoiceCollectionModule,
    SepayWebhookModule,
    SepayReconciliationModule.withScheduler(),
    PaymentOpsModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: LoggingExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseTransformInterceptor,
    },
  ],
})
export class AppModule {}
