import { Inject, Injectable, Logger } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { DependencyUnavailableException } from 'modules/invoice-context/domain/exceptions/dependency-unavailable.exception';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import type { InvoiceCollectionLock } from 'modules/receipt-ledger/domain/entities/invoice-collection-lock.entity';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import { InvoiceVoidCompleteCommand } from '../commands/invoice-void-complete/invoice-void-complete.command';
import { InvoiceVoidRecoveryConstant } from './invoice-void-recovery.constant';

/**
 * P14-05d: finishes cancellations whose completion call was lost. Only a committed
 * `void` in Tenancy finalizes here; an invoice still issued stays held until Tenancy
 * reports `succeeded=false` (P14-05e/05g), because Tenancy may still be retrying.
 */
@Injectable()
export class InvoiceVoidRecoveryHandler {
  private readonly logger = new Logger(InvoiceVoidRecoveryHandler.name);

  constructor(
    @Inject(RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY)
    private readonly invoiceLocks: InvoiceCollectionLockRepository,
    @Inject(INVOICE_CONTEXT_DI_TOKEN.READER)
    private readonly invoices: InvoiceContextReader,
    private readonly commandBus: CommandBus,
  ) {}

  async execute(now: Date = new Date()): Promise<void> {
    const stale = await this.invoiceLocks.findPendingVoidsOlderThan(
      new Date(now.getTime() - InvoiceVoidRecoveryConstant.STALE_AFTER_MS),
      InvoiceVoidRecoveryConstant.BATCH_SIZE,
    );
    for (const lock of stale) {
      try {
        await this.recover(lock, now);
      } catch (error) {
        this.logger.error(
          `Void recovery failed for invoice ${lock.invoiceId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  private async recover(lock: InvoiceCollectionLock, now: Date): Promise<void> {
    const cancellationId = lock.cancellationId;
    if (!cancellationId) {
      return;
    }
    let status: InvoiceStatus;
    try {
      const invoice = await this.invoices.get(
        lock.invoiceId,
        lock.landlordId,
        InvoiceAction.READ,
      );
      status = invoice.invoiceStatus;
    } catch (error) {
      if (error instanceof DependencyUnavailableException) {
        return; // Next tick retries.
      }
      throw error;
    }

    if (status === InvoiceStatus.VOID) {
      await this.commandBus.execute(
        new InvoiceVoidCompleteCommand(lock.invoiceId, cancellationId, true),
      );
      this.logger.log(
        `Finalized cancellation ${cancellationId} for void invoice ${lock.invoiceId}`,
      );
      return;
    }
    const ageMinutes = Math.round(
      (now.getTime() - lock.updatedAt.getTime()) / 60_000,
    );
    this.logger.warn(
      `Cancellation ${cancellationId} still holds ${status} invoice ${lock.invoiceId} after ${ageMinutes} min; waiting for Tenancy completion`,
    );
  }
}
