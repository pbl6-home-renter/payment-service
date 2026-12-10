import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { formatOpsEvent } from 'modules/payment-ops/application/services/ops-event.formatter';
import { classifyPaymentFailure } from 'modules/payment-ops/infrastructure/logging/payment-failure.classifier';
import { OutboxRelayHandler } from '../../application/outbox-relay/outbox-relay.handler';

@Injectable()
export class OutboxRelayScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelayScheduler.name);
  private timer?: NodeJS.Timeout;
  private inFlight?: Promise<void>;

  constructor(
    private readonly config: ApiConfigService,
    private readonly handler: OutboxRelayHandler,
  ) {}

  onModuleInit(): void {
    const { relayEnabled, relayIntervalMs } = this.config.outboxConfig;

    if (!relayEnabled) return;

    this.timer = setInterval(() => this.tick(), relayIntervalMs);

    this.tick();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);

    await this.inFlight;
  }

  private tick(): void {
    if (this.inFlight) return;
    this.inFlight = this.handler
      .execute()
      .catch((error: unknown) =>
        this.logger.error(
          formatOpsEvent('outbox.relay_failed', {
            kind: classifyPaymentFailure(error),
          }),
        ),
      )
      .finally(() => {
        this.inFlight = undefined;
      });
  }
}
