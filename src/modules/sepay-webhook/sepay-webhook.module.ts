import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { MoneyReceiptModule } from 'modules/money-receipt/money-receipt.module';
import { ReceivingConnectionModule } from 'modules/receiving-connection/receiving-connection.module';
import { SepayReceiptIngestCommandHandler } from './application/commands/sepay-receipt-ingest/sepay-receipt-ingest.command.handler';
import { SepayWebhookIngestService } from './application/services/sepay-webhook-ingest.service';
import { SepayWebhookController } from './presentation/http/controllers/sepay-webhook.controller';
import { SepayWebhookAuthGuard } from './presentation/http/guards/sepay-webhook-auth.guard';
import { SepayWebhookReceiveService } from './presentation/http/services/sepay-webhook-receive.service';
import { SEPAY_WEBHOOK_DI_TOKEN } from './sepay-webhook.di-token';

@Module({
  imports: [CqrsModule, MoneyReceiptModule, ReceivingConnectionModule],
  controllers: [SepayWebhookController],
  providers: [
    {
      provide: SEPAY_WEBHOOK_DI_TOKEN.SECRET,
      inject: [ApiConfigService],
      useFactory: (config: ApiConfigService): string =>
        config.sepayWebhookSecret,
    },
    {
      provide: SEPAY_WEBHOOK_DI_TOKEN.INGEST,
      useClass: SepayWebhookIngestService,
    },
    SepayReceiptIngestCommandHandler,
    SepayWebhookAuthGuard,
    SepayWebhookReceiveService,
  ],
})
export class SepayWebhookModule {}
