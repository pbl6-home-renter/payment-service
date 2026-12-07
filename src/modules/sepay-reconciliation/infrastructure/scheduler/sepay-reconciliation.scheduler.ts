import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CommandBus } from '@nestjs/cqrs';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import {
  getConfigBoolean,
  getConfigNumber,
} from 'shared/infrastructure/config/config-value';
import { SepayTransactionsReconcileCommand } from '../../application/commands/sepay-transactions-reconcile/sepay-transactions-reconcile.command';
import type { SepayTransactionsReconcileResult } from '../../application/commands/sepay-transactions-reconcile/sepay-transactions-reconcile.result';

@Injectable()
export class SepayReconciliationScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(SepayReconciliationScheduler.name);
  private timer?: NodeJS.Timeout;
  private inFlight?: Promise<void>;

  constructor(
    private readonly config: ConfigService,
    private readonly api: ApiConfigService,
    private readonly commands: CommandBus,
  ) {}

  onApplicationBootstrap(): void {
    const { apiToken } = this.api.sepay;
    if (
      !getConfigBoolean(this.config, 'SEPAY_RECONCILIATION_ENABLED', true) ||
      !apiToken ||
      apiToken === 'replace_with_sandbox_token'
    )
      return;

    const interval = getConfigNumber(
      this.config,
      'SEPAY_RECONCILIATION_INTERVAL_MS',
      60_000,
    );
    if (
      !Number.isSafeInteger(interval) ||
      interval <= 0 ||
      interval > 2_147_483_647
    ) {
      throw new Error(
        'SEPAY_RECONCILIATION_INTERVAL_MS must be a positive timer interval',
      );
    }
    this.timer = setInterval(() => this.tick(), interval);
    this.tick();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.inFlight;
  }

  private tick(): void {
    if (this.inFlight) return;
    this.inFlight = this.commands
      .execute<
        SepayTransactionsReconcileCommand,
        SepayTransactionsReconcileResult
      >(new SepayTransactionsReconcileCommand())
      .then(({ failedAccounts }) => {
        if (failedAccounts > 0) {
          this.logger.warn(
            `SePay reconciliation failed for ${failedAccounts} account(s)`,
          );
        }
      })
      .catch(() => this.logger.error('SePay reconciliation cycle failed'))
      .finally(() => {
        this.inFlight = undefined;
      });
  }
}
