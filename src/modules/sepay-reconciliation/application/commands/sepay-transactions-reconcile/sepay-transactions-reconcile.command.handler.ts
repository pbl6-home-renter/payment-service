import { Inject, Logger } from '@nestjs/common';
import { CommandBus, CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { SepayReceiptAllocateCommand } from 'modules/invoice-collection/application/commands/sepay-receipt-allocate/sepay-receipt-allocate.command';
import type { SepayReceiptAllocateResult } from 'modules/invoice-collection/application/models/sepay-receipt-allocate-result.model';
import {
  fingerprint,
  formatOpsEvent,
} from 'modules/payment-ops/application/services/ops-event.formatter';
import type { MoneyReceiptInsertResult } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { SepaySourceKey } from 'modules/money-receipt/domain/value-objects/sepay-source-key.vo';
import { BankCode } from 'modules/receiving-connection/domain/value-objects/bank-code.vo';
import { SepayReceiptIngestCommand } from 'modules/sepay-webhook/application/commands/sepay-receipt-ingest/sepay-receipt-ingest.command';
import { SepayFailureKind } from '../../../domain/enums/sepay-failure-kind.enum';
import { SepayTransactionsUnavailableException } from '../../../domain/exceptions/sepay-transactions-unavailable.exception';
import { SEPAY_RECONCILIATION_DI_TOKEN } from '../../../sepay-reconciliation.di-token';
import {
  OVERLAP_MS,
  PROVIDER_LAG_MS,
  WINDOW_MS,
} from '../../constants/sepay-reconciliation-time.constants';
import type {
  SepayReconciliationAccount,
  SepayReconciliationAccountQueryPort,
} from '../../ports/sepay-reconciliation-account-query.port';
import type { SepayReconciliationCheckpointPort } from '../../ports/sepay-reconciliation-checkpoint.port';
import type {
  SepayApiV2Transfer,
  SepayTransactionReaderPort,
  SepayTransferWindow,
} from '../../ports/sepay-transaction-reader.port';
import { roundDownToSecond, SECOND_MS } from '../../utils/time.util';
import {
  SepayTransactionsReconcileCommand,
  type SepayBackfill,
} from './sepay-transactions-reconcile.command';
import type { SepayReconciliationFailure } from './sepay-reconciliation-failure';
import type { SepayTransactionsReconcileResult } from './sepay-transactions-reconcile.result';

@CommandHandler(SepayTransactionsReconcileCommand)
export class SepayTransactionsReconcileCommandHandler implements ICommandHandler<
  SepayTransactionsReconcileCommand,
  SepayTransactionsReconcileResult
> {
  private readonly logger = new Logger(
    SepayTransactionsReconcileCommandHandler.name,
  );

  constructor(
    @Inject(SEPAY_RECONCILIATION_DI_TOKEN.ACCOUNTS)
    private readonly accounts: SepayReconciliationAccountQueryPort,
    @Inject(SEPAY_RECONCILIATION_DI_TOKEN.CHECKPOINTS)
    private readonly checkpoints: SepayReconciliationCheckpointPort,
    @Inject(SEPAY_RECONCILIATION_DI_TOKEN.TRANSACTIONS)
    private readonly transactions: SepayTransactionReaderPort,
    private readonly commands: CommandBus,
  ) {}

  async execute(
    command: SepayTransactionsReconcileCommand,
  ): Promise<SepayTransactionsReconcileResult> {
    if (command.backfill) {
      await this.backfill(command.backfill);
      return { scannedAccounts: 1, failedAccounts: 0, failures: [] };
    }

    const now = new Date();
    const stableThrough = roundDownToSecond(now.getTime() - PROVIDER_LAG_MS);
    const accounts = await this.accounts.findEligible(now);
    const failures: SepayReconciliationFailure[] = [];
    for (const account of accounts) {
      try {
        await this.scanPeriodic(account, stableThrough);
      } catch (error) {
        // One unavailable account must not stop other accounts from progressing.
        // The scheduler classifies and logs the error; the checkpoint stays put.
        failures.push({ account, error });
      }
    }
    return {
      scannedAccounts: accounts.length,
      failedAccounts: failures.length,
      failures,
    };
  }

  private async scanPeriodic(
    account: SepayReconciliationAccount,
    stableThrough: number,
  ): Promise<void> {
    const checkpoint = await this.checkpoints.read(account.providerAccountId);
    const coveredThrough =
      checkpoint?.getTime() ?? roundDownToSecond(account.createdAt.getTime());
    if (stableThrough <= coveredThrough) return;

    const window = {
      from: new Date(coveredThrough - OVERLAP_MS),
      through: new Date(Math.min(stableThrough, coveredThrough + WINDOW_MS)),
    };
    await this.scan(account, window);
    await this.checkpoints.advance(
      account.providerAccountId,
      checkpoint,
      window.through,
    );
  }

  private async backfill(backfill: SepayBackfill): Promise<void> {
    const from = backfill.from.getTime();
    const through = backfill.through.getTime();
    if (
      !Number.isFinite(from) ||
      !Number.isFinite(through) ||
      from % SECOND_MS !== 0 ||
      through % SECOND_MS !== 0 ||
      from >= through ||
      through > Date.now()
    ) {
      throw new ValidationException(
        'Backfill requires a past interval at whole-second precision',
      );
    }

    // The provider's bounds are inclusive. Repeating the boundary is safe.
    for (let start = from; start < through; start += WINDOW_MS) {
      const [account] = await this.accounts.findEligible(
        new Date(),
        backfill.providerAccountId,
      );
      if (!account) {
        throw new ValidationException(
          'Backfill requires an eligible sandbox account',
        );
      }
      await this.scan(account, {
        from: new Date(start),
        through: new Date(Math.min(start + WINDOW_MS, through)),
      });
    }
  }

  private async scan(
    account: SepayReconciliationAccount,
    window: SepayTransferWindow,
  ): Promise<void> {
    const seen = new Set<Uuid>();
    let total: number | undefined;
    for (let page = 1; ; page++) {
      const [tracked] = await this.accounts.findEligible(
        new Date(),
        account.providerAccountId,
      );
      if (tracked?.connectionId !== account.connectionId) {
        throw new ValidationException(
          'The sandbox account stopped being eligible during reconciliation',
        );
      }
      const result = await this.transactions.readPage(
        account.providerAccountId,
        window,
        page,
      );
      total ??= result.total;
      if (total !== result.total) {
        throw new SepayTransactionsUnavailableException(
          SepayFailureKind.BAD_RESPONSE,
          'SePay pagination changed during the scan',
        );
      }

      for (const transfer of result.transfers) {
        await this.ingest(account, transfer);
      }
      for (const id of result.ids) seen.add(id);
      if (!result.hasMore) break;
    }
    // Offset pages can overlap or repeat. Missing IDs mean coverage was incomplete.
    if (seen.size !== total) {
      throw new SepayTransactionsUnavailableException(
        SepayFailureKind.BAD_RESPONSE,
        'SePay pagination did not cover the reported transactions',
      );
    }
  }

  private async ingest(
    account: SepayReconciliationAccount,
    transfer: SepayApiV2Transfer,
  ): Promise<void> {
    const { providerAccountId, ...transaction } = transfer;
    const verified =
      providerAccountId === account.providerAccountId.toLowerCase() &&
      transaction.accountNumber === account.accountNumber;
    const result = await this.commands.execute<
      SepayReceiptIngestCommand,
      MoneyReceiptInsertResult
    >(
      new SepayReceiptIngestCommand({
        ...transaction,
        bankCode: verified ? BankCode.create(account.bankCode) : null,
        verifiedProviderAccountId: verified ? account.providerAccountId : null,
      }),
    );
    // P14-01 assumes reference_number and webhook referenceCode identify the same bank transfer.
    const sourceKey = verified
      ? SepaySourceKey.tryOf(
          account.providerAccountId,
          transaction.bankReference,
        )
      : null;
    const receipt = result.receipt;
    let allocation: SepayReceiptAllocateResult | undefined;
    if (
      sourceKey &&
      receipt.sourceKey?.equals(sourceKey) &&
      receipt.receivingConnectionId === account.connectionId &&
      receipt.isAwaitingMatch()
    ) {
      allocation = await this.commands.execute<
        SepayReceiptAllocateCommand,
        SepayReceiptAllocateResult
      >(new SepayReceiptAllocateCommand(receipt.id));
    }
    // Overlapping windows replay known transfers every cycle; log recoveries only.
    if (result.inserted) {
      this.logger.log(
        formatOpsEvent('sepay.reconcile.receipt_stored', {
          txn: fingerprint(transaction.providerTransactionId),
          receipt: receipt.id,
          status: receipt.status,
          allocation: allocation?.outcome,
        }),
      );
    }
  }
}
