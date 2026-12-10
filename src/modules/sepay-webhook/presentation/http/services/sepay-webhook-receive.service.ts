import {
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  fingerprint,
  formatOpsEvent,
} from 'modules/payment-ops/application/services/ops-event.formatter';
import { classifyPaymentFailure } from 'modules/payment-ops/infrastructure/logging/payment-failure.classifier';
import { SepayWebhookIngestOutcome } from '../../../application/enums/sepay-webhook-ingest-outcome.enum';
import type { SepayWebhookIngestResult } from '../../../application/models/sepay-webhook-ingest-result.model';
import type {
  SepayWebhookIncomingTransfer,
  SepayWebhookIngestPort,
} from '../../../application/ports/sepay-webhook-ingest.port';
import { SEPAY_WEBHOOK_DI_TOKEN } from '../../../sepay-webhook.di-token';

@Injectable()
export class SepayWebhookReceiveService {
  private readonly logger = new Logger(SepayWebhookReceiveService.name);

  constructor(
    @Optional()
    @Inject(SEPAY_WEBHOOK_DI_TOKEN.INGEST)
    private readonly ingestPort?: SepayWebhookIngestPort,
  ) {}

  async receive(transfer: SepayWebhookIncomingTransfer): Promise<void> {
    // The provider ID is fingerprinted; amount, content and account stay out of logs.
    const txn = fingerprint(transfer.id);
    if (!this.ingestPort) {
      this.logger.error(
        formatOpsEvent('sepay.webhook.failed', {
          kind: 'ingest_unavailable',
          txn,
        }),
      );
      throw new ServiceUnavailableException({ code: 'DEPENDENCY_UNAVAILABLE' });
    }

    let result: SepayWebhookIngestResult;
    try {
      result = await this.ingestPort.ingest(transfer);
    } catch (error) {
      // Persistence errors can contain query parameters and payment data, so only
      // the classified kind is logged.
      this.logger.error(
        formatOpsEvent('sepay.webhook.failed', {
          kind: classifyPaymentFailure(error),
          txn,
        }),
      );
      throw new InternalServerErrorException();
    }
    if (
      result.outcome !== SepayWebhookIngestOutcome.STORED &&
      result.outcome !== SepayWebhookIngestOutcome.DUPLICATE
    ) {
      throw new InternalServerErrorException();
    }
    this.logger.log(
      formatOpsEvent('sepay.webhook.received', {
        outcome: result.outcome,
        txn,
        receipt: result.receiptId,
        status: result.receiptStatus,
        allocation: result.allocation,
      }),
    );
  }
}
