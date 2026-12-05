import {
  Inject,
  Injectable,
  InternalServerErrorException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  SepayWebhookIncomingTransfer,
  SepayWebhookIngestPort,
  SepayWebhookIngestResult,
} from '../../../application/ports/sepay-webhook-ingest.port';
import { SEPAY_WEBHOOK_DI_TOKEN } from '../../../sepay-webhook.di-token';

@Injectable()
export class SepayWebhookReceiveService {
  constructor(
    @Optional()
    @Inject(SEPAY_WEBHOOK_DI_TOKEN.INGEST)
    private readonly ingestPort?: SepayWebhookIngestPort,
  ) {}

  async receive(transfer: SepayWebhookIncomingTransfer): Promise<void> {
    if (!this.ingestPort) {
      throw new ServiceUnavailableException({ code: 'DEPENDENCY_UNAVAILABLE' });
    }

    let outcome: SepayWebhookIngestResult;
    try {
      outcome = await this.ingestPort.ingest(transfer);
    } catch {
      // Persistence errors can contain query parameters and payment data.
      throw new InternalServerErrorException();
    }
    if (outcome !== 'stored' && outcome !== 'duplicate') {
      throw new InternalServerErrorException();
    }
  }
}
