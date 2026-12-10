import { createHash } from 'node:crypto';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import { InvoiceRefund } from 'modules/invoice-refund/domain/entities/invoice-refund.entity';
import { RefundExceedsExcessException } from 'modules/invoice-refund/domain/exceptions/refund-exceeds-excess.exception';
import type { InvoiceRefundRepository } from 'modules/invoice-refund/domain/repositories/invoice-refund.repository';
import { IdempotencyRecord } from 'modules/invoice-refund/domain/value-objects/idempotency-record.vo';
import { INVOICE_REFUND_DI_TOKEN } from 'modules/invoice-refund/invoice-refund.di-token';
import { InvoiceNotIssuedException } from 'modules/receipt-ledger/domain/exceptions/invoice-not-issued.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import { IdempotencyKeyReusedException } from '../../../domain/exceptions/idempotency-key-reused.exception';
import { ManualReceiptActorForbiddenException } from '../../../domain/exceptions/manual-receipt-actor-forbidden.exception';
import { InvoiceCollectionCalculator } from '../../../domain/services/invoice-collection.calculator';
import { INVOICE_COLLECTION_DI_TOKEN } from '../../../invoice-collection.di-token';
import type { RefundNotificationOutboxPort } from '../../ports/payment-notification-outbox.port';
import { ExcessRefundRecordCommand } from './excess-refund-record.command';

/**
 * Records that the landlord returned excess money outside Rentify (P14-D111). Nothing
 * is transferred and receipts/ledger stay untouched, so `collectedAmount` and the
 * derived `paid` status do not change. The invoice lock serializes refunds with
 * allocations and adjustments, so concurrent refunds see the excess one at a time.
 *
 * P14-08e adds the `payment.refunded` outbox message inside the same transaction,
 * only when a new refund was inserted.
 */
@CommandHandler(ExcessRefundRecordCommand)
export class ExcessRefundRecordCommandHandler implements ICommandHandler<
  ExcessRefundRecordCommand,
  InvoiceRefund
> {
  constructor(
    @Inject(INVOICE_CONTEXT_DI_TOKEN.READER)
    private readonly invoices: InvoiceContextReader,
    @Inject(RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY)
    private readonly ledger: LedgerEntryRepository,
    @Inject(RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY)
    private readonly invoiceLocks: InvoiceCollectionLockRepository,
    @Inject(INVOICE_REFUND_DI_TOKEN.REPOSITORY)
    private readonly refunds: InvoiceRefundRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    @Inject(INVOICE_COLLECTION_DI_TOKEN.PAYMENT_NOTIFICATION_OUTBOX)
    private readonly notifications: RefundNotificationOutboxPort,
  ) {}

  async execute(command: ExcessRefundRecordCommand): Promise<InvoiceRefund> {
    const { invoiceId, actor, amount, occurredAt, idempotencyKey } = command;
    if (actor.status !== UserStatus.ACTIVE) {
      throw new ManualReceiptActorForbiddenException();
    }
    const landlordId = actor.id;

    // The total of an issued invoice never changes, so it is safe to read before locking.
    const invoice = await this.invoices.get(
      invoiceId,
      landlordId,
      InvoiceAction.WRITE,
    );
    if (invoice.landlordId?.toLowerCase() !== landlordId.toLowerCase()) {
      throw new InvoiceNotFoundException();
    }

    const reason = command.reason.trim();
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          invoiceId,
          amount: String(amount.value),
          occurredAt: occurredAt.toISOString(),
          reason,
        }),
      )
      .digest('hex');
    const idempotency = IdempotencyRecord.of(idempotencyKey, requestHash);

    return this.unitOfWork.run(async (context) => {
      const lock = await this.invoiceLocks.getOrCreateForUpdate(
        invoiceId,
        landlordId,
        context,
      );
      // A committed replay keeps its original result even if the excess is gone by now.
      const stored = await this.refunds.findByLandlordIdempotencyKey(
        landlordId,
        idempotencyKey,
        context,
      );
      if (stored) {
        return replay(stored, idempotency);
      }

      if (invoice.invoiceStatus !== InvoiceStatus.ISSUED) {
        throw new InvoiceNotIssuedException();
      }
      lock.assertCanAllocate();

      const collected = await this.ledger.sumEffectiveByInvoice(
        invoiceId,
        context,
      );
      const refunded = await this.refunds.sumByInvoice(invoiceId, context);
      const { excessAmount } = InvoiceCollectionCalculator.calculate(
        invoice.totalAmount,
        collected,
        refunded,
      );
      if (amount.value > excessAmount) {
        throw new RefundExceedsExcessException();
      }

      const { refund, inserted } = await this.refunds.insertOnce(
        InvoiceRefund.record({
          invoiceId,
          landlordId,
          amount,
          occurredAt,
          actorId: actor.id,
          reason,
          idempotency,
        }),
        context,
      );
      // The same key was committed meanwhile by a request on another invoice.
      if (!inserted) {
        return replay(refund, idempotency);
      }
      await this.notifications.appendRefunded(refund, invoice, context);
      return refund;
    });
  }
}

function replay(
  stored: InvoiceRefund,
  idempotency: IdempotencyRecord,
): InvoiceRefund {
  if (!stored.idempotency.matches(idempotency.requestHash)) {
    throw new IdempotencyKeyReusedException();
  }
  return stored;
}
