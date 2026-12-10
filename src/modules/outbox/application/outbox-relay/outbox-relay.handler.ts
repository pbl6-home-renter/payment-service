import { Inject, Injectable, Logger } from '@nestjs/common';
import { MESSAGE_BROKER_DI_TOKEN } from 'shared/application/di-tokens';
import { IMessageBrokerPublisher } from 'shared/application/ports/message-broker-publisher.port';
import { IntegrationEvent } from 'shared/application/messaging/integration-event';
import { OutboxConfig } from 'shared/application/messaging/outbox.config';
import { PaymentFailureKind } from 'modules/payment-ops/domain/enums/payment-failure-kind.enum';
import { formatOpsEvent } from 'modules/payment-ops/application/services/ops-event.formatter';
import { OUTBOX_DI_TOKEN } from '../../outbox.di-token';
import { OutboxRepository } from '../../domain/repositories/outbox.repository';
import { OutboxMessage } from '../../domain/entities/outbox-message.entity';
import { RetryPolicy } from '../../domain/value-objects/retry-policy.vo';
import { OutboxStatus } from '../../domain/enums/outbox-status.enum';

const PURGE_INTERVAL_MS = 60 * 60 * 1000;

@Injectable()
export class OutboxRelayHandler {
  private readonly logger = new Logger(OutboxRelayHandler.name);
  private lastReclaimAt = 0;
  private lastPurgeAt = 0;
  private readonly retryPolicy: RetryPolicy;
  private readonly paymentNotificationRetryPolicy: RetryPolicy;

  constructor(
    @Inject(OUTBOX_DI_TOKEN.REPOSITORY)
    private readonly outboxRepository: OutboxRepository,
    @Inject(MESSAGE_BROKER_DI_TOKEN.PUBLISHER)
    private readonly publisher: IMessageBrokerPublisher,
    @Inject(OUTBOX_DI_TOKEN.CONFIG)
    private readonly config: OutboxConfig,
  ) {
    this.retryPolicy = RetryPolicy.create({
      maxAttempts: this.config.maxAttempts,
      baseDelayMs: this.config.retryBaseDelayMs,
      maxDelayMs: this.config.retryMaxDelayMs,
    });
    this.paymentNotificationRetryPolicy = RetryPolicy.forever(
      this.config.retryBaseDelayMs,
      this.config.retryMaxDelayMs,
    );
  }

  async execute(): Promise<void> {
    const now = Date.now();

    if (now - this.lastReclaimAt >= this.config.claimTimeoutMs / 4) {
      this.lastReclaimAt = now;
      await this.outboxRepository.reclaimStale(this.config.claimTimeoutMs);
    }

    const batch = await this.outboxRepository.claimBatch(
      this.config.relayBatchSize,
    );

    await Promise.all(batch.map((message) => this.relay(message)));

    if (now - this.lastPurgeAt >= PURGE_INTERVAL_MS) {
      this.lastPurgeAt = now;
      await this.outboxRepository.purgePublished(
        new Date(now - this.config.retentionMs),
      );
    }
  }

  private async relay(message: OutboxMessage): Promise<void> {
    // claimBatch always sets claimed_at; it identifies this claim when saving.
    const claimedAt = message.claimedAt;
    if (!claimedAt) {
      this.logger.error(
        `Outbox message ${message.id} was returned without a claim`,
      );
      return;
    }

    try {
      await this.publisher.publishWithConfirm(
        this.toIntegrationEvent(message),
        {
          timeoutMs: this.config.publishTimeoutMs,
        },
      );

      message.markPublished(new Date());
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);

      this.logger.error(
        formatOpsEvent('outbox.publish_failed', {
          kind: PaymentFailureKind.BROKER_ERROR,
          message: message.id,
          type: message.eventType,
          aggregate: message.aggregateId,
          attempt: message.retryCount + 1,
          reason,
        }),
      );

      // P14-08b: a broker outage must never exhaust payment notifications.
      // Keep the stored event ID so Community can deduplicate ambiguous confirms.
      const policy =
        message.eventType === 'notification.requested' &&
        message.payload.sourceService === 'payment-service'
          ? this.paymentNotificationRetryPolicy
          : this.retryPolicy;
      message.markFailedAttempt(reason, policy, new Date());
      if (message.status === OutboxStatus.FAILED) {
        // FAILED blocks every later event of this aggregate until it is requeued.
        this.logger.error(
          formatOpsEvent('outbox.message_failed', {
            kind: PaymentFailureKind.BROKER_ERROR,
            message: message.id,
            type: message.eventType,
            aggregate: message.aggregateId,
            attempts: message.retryCount,
            hint: `npm run outbox:requeue -- ${message.id}`,
          }),
        );
      }
    }

    try {
      const owned = await this.outboxRepository.saveClaimOutcome(
        message,
        claimedAt,
      );
      if (!owned) {
        this.logger.warn(
          `Outbox message ${message.id} was processed after its claim expired`,
        );
      }
    } catch {
      // Driver errors can echo the payload as a query parameter; log the kind only.
      this.logger.error(
        formatOpsEvent('outbox.save_failed', {
          kind: PaymentFailureKind.DB_ERROR,
          message: message.id,
        }),
      );
    }
  }

  private toIntegrationEvent(message: OutboxMessage): IntegrationEvent {
    return {
      id: message.id,
      eventType: message.eventType,
      routingKey: message.routingKey,
      aggregateType: message.aggregateType,
      aggregateId: message.aggregateId,
      payload: message.payload,
      headers: message.headers,
      occurredAt: message.headers?.occurredAt
        ? String(message.headers.occurredAt)
        : message.createdAt.toISOString(),
    };
  }
}
