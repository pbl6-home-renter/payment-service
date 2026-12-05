import { Module } from '@nestjs/common';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { SepayWebhookController } from './presentation/http/controllers/sepay-webhook.controller';
import { SepayWebhookAuthGuard } from './presentation/http/guards/sepay-webhook-auth.guard';
import { SepayWebhookReceiveService } from './presentation/http/services/sepay-webhook-receive.service';
import { SEPAY_WEBHOOK_DI_TOKEN } from './sepay-webhook.di-token';

@Module({
  controllers: [SepayWebhookController],
  providers: [
    {
      provide: SEPAY_WEBHOOK_DI_TOKEN.SECRET,
      inject: [ApiConfigService],
      useFactory: (config: ApiConfigService): string =>
        config.sepayWebhookSecret,
    },
    SepayWebhookAuthGuard,
    SepayWebhookReceiveService,
  ],
})
export class SepayWebhookModule {}
