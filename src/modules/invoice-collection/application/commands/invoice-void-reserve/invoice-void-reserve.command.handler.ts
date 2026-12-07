import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import { VoidReservationStatus } from '../../../domain/enums/void-reservation-status.enum';
import type { VoidReservationResult } from '../../models/void-reservation-result.model';
import { InvoiceVoidReserveCommand } from './invoice-void-reserve.command';

/**
 * P14-05d: holds the invoice for a Tenancy cancellation while nothing was collected.
 * Runs under the same collection lock as every allocation, so commit order decides
 * between the cancellation and incoming money (P14-D111).
 */
@CommandHandler(InvoiceVoidReserveCommand)
export class InvoiceVoidReserveCommandHandler implements ICommandHandler<
  InvoiceVoidReserveCommand,
  VoidReservationResult
> {
  constructor(
    @Inject(RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY)
    private readonly invoiceLocks: InvoiceCollectionLockRepository,
    @Inject(RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY)
    private readonly ledger: LedgerEntryRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
  ) {}

  execute({
    invoiceId,
    landlordId,
    cancellationId,
  }: InvoiceVoidReserveCommand): Promise<VoidReservationResult> {
    return this.unitOfWork.run(async (context) => {
      const lock = await this.invoiceLocks.getOrCreateForUpdate(
        invoiceId,
        landlordId,
        context,
      );
      if (lock.landlordId !== landlordId) {
        throw new InvoiceNotFoundException();
      }
      // Adjustments count, so an invoice adjusted back to zero can be cancelled.
      const collected = await this.ledger.sumEffectiveByInvoice(
        invoiceId,
        context,
      );
      lock.reserveVoid(cancellationId, collected);
      await this.invoiceLocks.save(lock, context);
      return { reservationId: lock.id, status: VoidReservationStatus.RESERVED };
    });
  }
}
