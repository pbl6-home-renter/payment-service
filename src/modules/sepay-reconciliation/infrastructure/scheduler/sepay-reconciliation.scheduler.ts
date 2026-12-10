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
import { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';
import { formatOpsEvent } from 'modules/payment-ops/application/services/ops-event.formatter';
import { classifyPaymentFailure } from 'modules/payment-ops/infrastructure/logging/payment-failure.classifier';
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
    const startedAt = Date.now();
    this.inFlight = this.commands
      .execute<
        SepayTransactionsReconcileCommand,
        SepayTransactionsReconcileResult
      >(new SepayTransactionsReconcileCommand())
      .then((result) => this.report(result, Date.now() - startedAt))
      .catch((error: unknown) =>
        this.logger.error(
          formatOpsEvent('sepay.reconcile.cycle_failed', {
            kind: classifyPaymentFailure(error),
          }),
        ),
      )
      .finally(() => {
        this.inFlight = undefined;
      });
  }

  private report(
    {
      scannedAccounts,
      failedAccounts,
      failures,
    }: SepayTransactionsReconcileResult,
    durationMs: number,
  ): void {
    // The provider account ID is not a credential and is what sepay:backfill needs.
    for (const { account, error } of failures) {
      this.logger.warn(
        formatOpsEvent('sepay.reconcile.account_failed', {
          kind: classifyPaymentFailure(error),
          provider_account: account.providerAccountId,
          account: BankAccount.mask(account.accountNumber),
        }),
      );
    }
    const event = formatOpsEvent('sepay.reconcile.cycle', {
      accounts: scannedAccounts,
      failed: failedAccounts,
      duration_ms: durationMs,
    });
    if (failedAccounts > 0) this.logger.warn(event);
    else this.logger.log(event);
  }
}
