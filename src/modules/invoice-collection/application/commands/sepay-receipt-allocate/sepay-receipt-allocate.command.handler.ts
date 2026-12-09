import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import type { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { MoneyReceiptReviewReason } from 'modules/money-receipt/domain/enums/money-receipt-review-reason.enum';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import type { PaymentReference } from 'modules/payment-reference/domain/entities/payment-reference.entity';
import type { PaymentQrIssuanceRepository } from 'modules/payment-reference/domain/repositories/payment-qr-issuance.repository';
import type { PaymentReferenceRepository } from 'modules/payment-reference/domain/repositories/payment-reference.repository';
import { PAYMENT_REFERENCE_DI_TOKEN } from 'modules/payment-reference/payment-reference.di-token';
import { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { AllocationSource } from 'modules/receipt-ledger/domain/enums/allocation-source.enum';
import { InvoiceCollectionState } from 'modules/receipt-ledger/domain/enums/invoice-collection-state.enum';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { VndAmount as LedgerVndAmount } from 'modules/receipt-ledger/domain/value-objects/vnd-amount.vo';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { RECEIVING_CONNECTION_DI_TOKEN } from 'modules/receiving-connection/receiving-connection.di-token';
import { INVOICE_COLLECTION_DI_TOKEN } from '../../../invoice-collection.di-token';
import type { PaymentNotificationOutboxPort } from '../../ports/payment-notification-outbox.port';
import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import { ReceiptAllocationOutcome } from '../../../domain/enums/receipt-allocation-outcome.enum';
import { ReceiptNotFoundException } from '../../../domain/exceptions/receipt-not-found.exception';
import { SepayReceiptMatcher } from '../../../domain/services/sepay-receipt.matcher';
import type { SepayReceiptAllocateResult } from '../../models/sepay-receipt-allocate-result.model';
import { SepayReceiptAllocateCommand } from './sepay-receipt-allocate.command';

/**
 * P14-06c: allocates a stored SePay receipt to the invoice whose code and receiving
 * account both match, with the full amount actually received. Anything else waits in
 * review. Repeats (webhook replay, reconciliation, concurrent workers) write nothing new.
 */
@CommandHandler(SepayReceiptAllocateCommand)
export class SepayReceiptAllocateCommandHandler implements ICommandHandler<
  SepayReceiptAllocateCommand,
  SepayReceiptAllocateResult
> {
  constructor(
    @Inject(MONEY_RECEIPT_DI_TOKEN.REPOSITORY)
    private readonly receipts: MoneyReceiptRepository,
    @Inject(PAYMENT_REFERENCE_DI_TOKEN.REFERENCE_REPOSITORY)
    private readonly references: PaymentReferenceRepository,
    @Inject(PAYMENT_REFERENCE_DI_TOKEN.QR_ISSUANCE_REPOSITORY)
    private readonly issuances: PaymentQrIssuanceRepository,
    @Inject(RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY)
    private readonly connections: ReceivingConnectionRepository,
    @Inject(INVOICE_CONTEXT_DI_TOKEN.READER)
    private readonly invoices: InvoiceContextReader,
    @Inject(RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY)
    private readonly ledger: LedgerEntryRepository,
    @Inject(RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY)
    private readonly invoiceLocks: InvoiceCollectionLockRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    @Inject(INVOICE_COLLECTION_DI_TOKEN.PAYMENT_NOTIFICATION_OUTBOX)
    private readonly notifications: PaymentNotificationOutboxPort,
  ) {}

  async execute({
    receiptId,
  }: SepayReceiptAllocateCommand): Promise<SepayReceiptAllocateResult> {
    const receipt = await this.receipts.findById(receiptId);
    if (!receipt) {
      throw new ReceiptNotFoundException();
    }
    if (!receipt.isAwaitingMatch()) {
      return resultOf(receipt);
    }

    const extraction = SepayReceiptMatcher.extractCode(
      receipt.paymentCode,
      contentOf(receipt),
    );
    const reference = extraction.code
      ? await this.references.findByCode(extraction.code)
      : null;
    const connection =
      reference && receipt.receivingConnectionId
        ? await this.connections.findById(receipt.receivingConnectionId)
        : null;
    const issuedToConnection =
      reference && connection
        ? await this.issuances.wasIssued(reference.id, connection.id)
        : false;
    const referenceReason = SepayReceiptMatcher.decideReference({
      extraction,
      reference,
      connection,
      receiptLandlordId: receipt.landlordId,
      issuedToConnection,
      // Commit order decides, not bank time (P14-D111).
      now: new Date(),
    });
    if (referenceReason || !reference) {
      return this.sendToReview(
        receipt.id,
        referenceReason ?? MoneyReceiptReviewReason.UNKNOWN_CODE,
      );
    }

    // Outside the transaction; `DependencyUnavailableException` propagates so the
    // receipt stays awaiting a match and SePay retries the webhook.
    const invoice = await this.readInvoice(reference);
    const invoiceReason = SepayReceiptMatcher.decideInvoice(
      invoice,
      reference.landlordId,
    );
    if (invoiceReason || !invoice) {
      return this.sendToReview(
        receipt.id,
        invoiceReason ?? MoneyReceiptReviewReason.AMBIGUOUS,
      );
    }
    return this.allocate(receipt.id, reference, invoice);
  }

  private async readInvoice(
    reference: PaymentReference,
  ): Promise<InvoiceContext | null> {
    try {
      return await this.invoices.get(
        reference.invoiceId,
        reference.landlordId,
        InvoiceAction.WRITE,
      );
    } catch (error) {
      if (error instanceof InvoiceNotFoundException) {
        return null;
      }
      throw error;
    }
  }

  private sendToReview(
    receiptId: Uuid,
    reason: MoneyReceiptReviewReason,
  ): Promise<SepayReceiptAllocateResult> {
    return this.unitOfWork.run(async (context) => {
      const receipt = await this.receipts.findByIdForUpdate(receiptId, context);
      if (!receipt) {
        throw new ReceiptNotFoundException();
      }
      if (receipt.isAwaitingMatch()) {
        receipt.sendToReview(reason);
        await this.receipts.save(receipt, context);
      }
      return resultOf(receipt);
    });
  }

  /** The allocation and notification become visible together after commit. */
  private allocate(
    receiptId: Uuid,
    reference: PaymentReference,
    invoice: InvoiceContext,
  ): Promise<SepayReceiptAllocateResult> {
    const { invoiceId, landlordId } = reference;
    return this.unitOfWork.run(async (context) => {
      // Same lock order as manual receipts and the cancellation reservation.
      const lock = await this.invoiceLocks.getOrCreateForUpdate(
        invoiceId,
        landlordId,
        context,
      );
      const receipt = await this.receipts.findByIdForUpdate(receiptId, context);
      if (!receipt) {
        throw new ReceiptNotFoundException();
      }
      if (!receipt.isAwaitingMatch()) {
        return resultOf(receipt);
      }

      if (lock.state === InvoiceCollectionState.VOID_PENDING) {
        receipt.holdForInvoice(invoiceId);
      } else if (lock.state === InvoiceCollectionState.VOIDED) {
        receipt.sendToReview(MoneyReceiptReviewReason.INVOICE_VOID);
      } else {
        // The full amount received, even below or above the QR amount (P14-03g).
        await this.ledger.append(
          LedgerEntry.allocate({
            receiptId: receipt.id,
            invoiceId,
            landlordId,
            amount: LedgerVndAmount.of(receipt.amount.value),
            source: AllocationSource.AUTO,
            occurredAt: receipt.occurredAt,
            actorId: null,
          }),
          context,
        );
        receipt.markAllocated();
        await this.notifications.appendReceived(receipt, invoice, context);
      }
      await this.receipts.save(receipt, context);
      return resultOf(receipt);
    });
  }
}

/** Webhook ingestion keeps the provider's transfer text in the internal audit payload. */
function contentOf(receipt: MoneyReceipt): string | null {
  const audited = receipt.rawPayload?.content;
  return receipt.content ?? (typeof audited === 'string' ? audited : null);
}

function resultOf(receipt: MoneyReceipt): SepayReceiptAllocateResult {
  let outcome = ReceiptAllocationOutcome.NEEDS_REVIEW;
  if (receipt.status === MoneyReceiptStatus.ALLOCATED) {
    outcome = ReceiptAllocationOutcome.ALLOCATED;
  } else if (receipt.status === MoneyReceiptStatus.QUARANTINED) {
    outcome = ReceiptAllocationOutcome.QUARANTINED;
  } else if (
    receipt.reviewReason === MoneyReceiptReviewReason.INVOICE_CLOSING
  ) {
    outcome = ReceiptAllocationOutcome.HELD;
  }
  return { receiptId: receipt.id, outcome };
}
