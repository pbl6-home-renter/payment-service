import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import type { TransactionContext } from 'shared/domain/repositories/transaction-context';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import { MoneyReceiptReviewReason } from 'modules/money-receipt/domain/enums/money-receipt-review-reason.enum';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import type { InvoiceCollectionLock } from 'modules/receipt-ledger/domain/entities/invoice-collection-lock.entity';
import { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { AllocationSource } from 'modules/receipt-ledger/domain/enums/allocation-source.enum';
import { InvoiceCollectionState } from 'modules/receipt-ledger/domain/enums/invoice-collection-state.enum';
import { CancellationNotReservedException } from 'modules/receipt-ledger/domain/exceptions/cancellation-not-reserved.exception';
import { VoidOutcomeConflictException } from 'modules/receipt-ledger/domain/exceptions/void-outcome-conflict.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { VndAmount as LedgerVndAmount } from 'modules/receipt-ledger/domain/value-objects/vnd-amount.vo';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import { INVOICE_COLLECTION_DI_TOKEN } from '../../../invoice-collection.di-token';
import type { PaymentNotificationOutboxPort } from '../../ports/payment-notification-outbox.port';
import { VoidCompletionStatus } from '../../../domain/enums/void-completion-status.enum';
import type { VoidCompletionResult } from '../../models/void-completion-result.model';
import { InvoiceVoidCompleteCommand } from './invoice-void-complete.command';

/**
 * P14-05d: finalizes a reserved cancellation. Success voids collection and sends held
 * money to review; failure reopens collection only after Tenancy confirms the invoice
 * is still issued, then allocates held money. Repeats of the same outcome change nothing.
 */
@CommandHandler(InvoiceVoidCompleteCommand)
export class InvoiceVoidCompleteCommandHandler implements ICommandHandler<
  InvoiceVoidCompleteCommand,
  VoidCompletionResult
> {
  constructor(
    @Inject(RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY)
    private readonly invoiceLocks: InvoiceCollectionLockRepository,
    @Inject(RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY)
    private readonly ledger: LedgerEntryRepository,
    @Inject(MONEY_RECEIPT_DI_TOKEN.REPOSITORY)
    private readonly receipts: MoneyReceiptRepository,
    @Inject(INVOICE_CONTEXT_DI_TOKEN.READER)
    private readonly invoices: InvoiceContextReader,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    @Inject(INVOICE_COLLECTION_DI_TOKEN.PAYMENT_NOTIFICATION_OUTBOX)
    private readonly notifications: PaymentNotificationOutboxPort,
  ) {}

  async execute({
    invoiceId,
    cancellationId,
    succeeded,
  }: InvoiceVoidCompleteCommand): Promise<VoidCompletionResult> {
    const current = await this.invoiceLocks.findByInvoiceId(invoiceId);
    if (!current) {
      throw new CancellationNotReservedException(cancellationId);
    }
    current.assertHeldBy(cancellationId);
    let invoice: InvoiceContext | undefined;
    if (!succeeded && current.state === InvoiceCollectionState.VOID_PENDING) {
      // Outside the transaction: no row lock is held across the network call.
      invoice = await this.assertStillIssued(current, cancellationId);
    }

    return this.unitOfWork.run(async (context) => {
      const lock = await this.invoiceLocks.getOrCreateForUpdate(
        invoiceId,
        current.landlordId,
        context,
      );
      if (lock.completeVoid(cancellationId, succeeded)) {
        await this.invoiceLocks.save(lock, context);
        await this.settleHeldReceipts(lock, succeeded, context, invoice);
      }
      return {
        status: succeeded
          ? VoidCompletionStatus.COMPLETED
          : VoidCompletionStatus.RELEASED,
      };
    });
  }

  /** Throws `DependencyUnavailableException` (503) when Tenancy cannot answer. */
  private async assertStillIssued(
    lock: InvoiceCollectionLock,
    cancellationId: Uuid,
  ): Promise<InvoiceContext> {
    const invoice = await this.invoices.get(
      lock.invoiceId,
      lock.landlordId,
      InvoiceAction.READ,
    );
    if (invoice.invoiceStatus !== InvoiceStatus.ISSUED) {
      throw new VoidOutcomeConflictException(cancellationId);
    }
    return invoice;
  }

  private async settleHeldReceipts(
    lock: InvoiceCollectionLock,
    succeeded: boolean,
    context: TransactionContext,
    invoice?: InvoiceContext,
  ): Promise<void> {
    const held = await this.receipts.findHeldForInvoiceForUpdate(
      lock.invoiceId,
      context,
    );
    for (const receipt of held) {
      if (succeeded) {
        receipt.sendToReview(MoneyReceiptReviewReason.INVOICE_VOID);
      } else {
        // Code and account already matched when the receipt was held (P14-06c).
        await this.ledger.append(
          LedgerEntry.allocate({
            receiptId: receipt.id,
            invoiceId: lock.invoiceId,
            landlordId: lock.landlordId,
            amount: LedgerVndAmount.of(receipt.amount.value),
            source: AllocationSource.AUTO,
            occurredAt: receipt.occurredAt,
            actorId: null,
          }),
          context,
        );
        receipt.markAllocated();
        // A release that changes state always obtained the issued invoice above.
        await this.notifications.appendReceived(receipt, invoice!, context);
      }
      await this.receipts.save(receipt, context);
    }
  }
}
