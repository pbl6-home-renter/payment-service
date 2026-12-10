import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { CommandBus } from '@nestjs/cqrs';
import { isISO8601 } from 'class-validator';
import { isValidUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { formatOpsEvent } from 'modules/payment-ops/application/services/ops-event.formatter';
import { classifyPaymentFailure } from 'modules/payment-ops/infrastructure/logging/payment-failure.classifier';
import { SepayTransactionsReconcileCommand } from '../../application/commands/sepay-transactions-reconcile/sepay-transactions-reconcile.command';
import { SepayBackfillModule } from './sepay-backfill.module';

const logger = new ConsoleLogger('SepayBackfill');
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/;

async function main(): Promise<void> {
  const [providerAccountId, start, end, ...extra] = process.argv.slice(2);
  if (
    !isValidUuid(providerAccountId) ||
    !isDateTime(start) ||
    !isDateTime(end) ||
    extra.length
  ) {
    logger.error(
      'Usage: sepay:backfill -- <providerAccountId> <from ISO-8601> <through ISO-8601>',
    );
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(SepayBackfillModule, {
    abortOnError: false,
    logger: false,
  });
  try {
    await app.get(CommandBus).execute(
      new SepayTransactionsReconcileCommand({
        providerAccountId: providerAccountId.toLowerCase() as Uuid,
        from: new Date(start),
        through: new Date(end),
      }),
    );
    logger.log(
      formatOpsEvent('sepay.backfill.completed', {
        provider_account: providerAccountId.toLowerCase(),
        from: start,
        through: end,
      }),
    );
  } finally {
    await app.close();
  }
}

function isDateTime(value?: string): value is string {
  return (
    value !== undefined &&
    DATE_TIME.test(value) &&
    isISO8601(value, { strict: true, strictSeparator: true })
  );
}

void main().catch((error: unknown) => {
  logger.error(
    formatOpsEvent('sepay.backfill.failed', {
      kind: classifyPaymentFailure(error),
    }),
  );
  logger.error(
    'SePay backfill failed. Check the account, time window and dependencies before retrying.',
  );
  process.exitCode = 1;
});
