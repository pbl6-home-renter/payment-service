import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import {
  getConfigBoolean,
  getConfigNumber,
} from 'shared/infrastructure/config/config-value';
import type { PaymentOpsThresholds } from '../../application/models/payment-ops-thresholds.model';
import type { PaymentOpsSnapshotQueryPort } from '../../application/ports/payment-ops-snapshot-query.port';
import {
  ageSeconds,
  formatOpsEvent,
} from '../../application/services/ops-event.formatter';
import { evaluatePaymentOpsAlerts } from '../../application/services/payment-ops-alert.evaluator';
import { PAYMENT_OPS_DI_TOKEN } from '../../payment-ops.di-token';
import { classifyPaymentFailure } from '../logging/payment-failure.classifier';

const MINUTE_MS = 60_000;
const MAX_TIMER_MS = 2_147_483_647;

/**
 * Logs `event=payment.ops.snapshot` periodically and `event=payment.ops.alert` for
 * every threshold breach. The Fetch Payment Logs workflow summarises both.
 */
@Injectable()
export class PaymentOpsMonitorScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(PaymentOpsMonitorScheduler.name);
  private timer?: NodeJS.Timeout;
  private inFlight?: Promise<void>;
  private thresholds!: PaymentOpsThresholds;
  private previousOpenReceipts?: number;

  constructor(
    private readonly config: ConfigService,
    private readonly api: ApiConfigService,
    @Inject(PAYMENT_OPS_DI_TOKEN.SNAPSHOT_QUERY)
    private readonly snapshots: PaymentOpsSnapshotQueryPort,
  ) {}

  onApplicationBootstrap(): void {
    if (!getConfigBoolean(this.config, 'PAYMENT_OPS_MONITOR_ENABLED', true)) {
      return;
    }
    const interval = this.duration('PAYMENT_OPS_MONITOR_INTERVAL_MS', 5);
    this.thresholds = {
      reviewMaxAgeMs: this.duration('PAYMENT_OPS_REVIEW_MAX_AGE_MS', 24 * 60),
      reviewSpike: this.positive('PAYMENT_OPS_REVIEW_SPIKE', 10),
      outboxMaxAgeMs: this.duration('PAYMENT_OPS_OUTBOX_MAX_AGE_MS', 10),
      checkpointMaxLagMs: this.duration(
        'PAYMENT_OPS_CHECKPOINT_MAX_LAG_MS',
        30,
      ),
      checkCheckpoints: this.reconciliationEnabled(),
    };
    this.timer = setInterval(() => this.tick(), interval);
    this.tick();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.inFlight;
  }

  private tick(): void {
    if (this.inFlight) return;
    this.inFlight = this.check()
      .catch((error: unknown) =>
        this.logger.error(
          formatOpsEvent('payment.ops.snapshot_failed', {
            kind: classifyPaymentFailure(error),
          }),
        ),
      )
      .finally(() => {
        this.inFlight = undefined;
      });
  }

  private async check(): Promise<void> {
    const now = new Date();
    const snapshot = await this.snapshots.read(now);
    const findings = evaluatePaymentOpsAlerts(
      snapshot,
      this.thresholds,
      now,
      this.previousOpenReceipts,
    );
    this.previousOpenReceipts =
      snapshot.receiptsNeedsReview + snapshot.receiptsQuarantined;

    const maxLag = snapshot.checkpoints.reduce<number | null>(
      (max, checkpoint) =>
        Math.max(max ?? 0, ageSeconds(checkpoint.coveredThrough, now) ?? 0),
      null,
    );
    this.logger.log(
      formatOpsEvent('payment.ops.snapshot', {
        review_needs: snapshot.receiptsNeedsReview,
        review_quarantined: snapshot.receiptsQuarantined,
        review_oldest_age_s: ageSeconds(snapshot.oldestOpenReceiptAt, now),
        outbox_pending: snapshot.outboxPending,
        outbox_failed: snapshot.outboxFailed,
        outbox_oldest_age_s: ageSeconds(snapshot.oldestPendingOutboxAt, now),
        checkpoint_accounts: snapshot.checkpoints.length,
        checkpoint_max_lag_s: this.thresholds.checkCheckpoints ? maxLag : null,
        alerts: findings.length,
      }),
    );
    for (const finding of findings) {
      this.logger.warn(
        formatOpsEvent('payment.ops.alert', {
          alert: finding.alert,
          ...finding.fields,
        }),
      );
    }
  }

  private reconciliationEnabled(): boolean {
    const { apiToken } = this.api.sepay;
    return (
      getConfigBoolean(this.config, 'SEPAY_RECONCILIATION_ENABLED', true) &&
      !!apiToken &&
      apiToken !== 'replace_with_sandbox_token'
    );
  }

  private duration(key: string, defaultMinutes: number): number {
    const value = getConfigNumber(this.config, key, defaultMinutes * MINUTE_MS);
    if (!Number.isSafeInteger(value) || value <= 0 || value > MAX_TIMER_MS) {
      throw new Error(`${key} must be a positive duration in milliseconds`);
    }
    return value;
  }

  private positive(key: string, defaultValue: number): number {
    const value = getConfigNumber(this.config, key, defaultValue);
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new Error(`${key} must be a positive integer`);
    }
    return value;
  }
}
