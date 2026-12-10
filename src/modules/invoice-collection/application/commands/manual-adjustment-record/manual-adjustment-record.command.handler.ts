import { createHash } from 'node:crypto';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import type { InvoiceRefundRepository } from 'modules/invoice-refund/domain/repositories/invoice-refund.repository';
import { INVOICE_REFUND_DI_TOKEN } from 'modules/invoice-refund/invoice-refund.di-token';
import { MoneyReceiptSource } from 'modules/money-receipt/domain/enums/money-receipt-source.enum';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { AdjustmentConflictsRefundException } from 'modules/receipt-ledger/domain/exceptions/adjustment-conflicts-refund.exception';
import { AdjustmentNotAllowedException } from 'modules/receipt-ledger/domain/exceptions/adjustment-not-allowed.exception';
import { LedgerIdempotencyConflictException } from 'modules/receipt-ledger/domain/exceptions/ledger-idempotency-conflict.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { IdempotencyRecord } from 'modules/receipt-ledger/domain/value-objects/idempotency-record.vo';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import { IdempotencyKeyReusedException } from '../../../domain/exceptions/idempotency-key-reused.exception';
import { ManualReceiptActorForbiddenException } from '../../../domain/exceptions/manual-receipt-actor-forbidden.exception';
import { ReceiptNotFoundException } from '../../../domain/exceptions/receipt-not-found.exception';
import { INVOICE_COLLECTION_DI_TOKEN } from '../../../invoice-collection.di-token';
import type { AdjustmentNotificationOutboxPort } from '../../ports/adjustment-notification-outbox.port';
import { ManualAdjustmentRecordCommand } from './manual-adjustment-record.command';

/**
 * Appends a signed correction to a manual receipt (P14-D111). The source receipt and
 * earlier ledger entries stay untouched; the invoice lock serializes adjustments,
 * refunds and allocations of the same invoice.
 */
@CommandHandler(ManualAdjustmentRecordCommand)
export class ManualAdjustmentRecordCommandHandler implements ICommandHandler<
  ManualAdjustmentRecordCommand,
  LedgerEntry
> {
  constructor(
    @Inject(INVOICE_CONTEXT_DI_TOKEN.READER)
    private readonly invoices: InvoiceContextReader,
    @Inject(MONEY_RECEIPT_DI_TOKEN.REPOSITORY)
    private readonly receipts: MoneyReceiptRepository,
    @Inject(RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY)
    private readonly ledger: LedgerEntryRepository,
    @Inject(RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY)
    private readonly invoiceLocks: InvoiceCollectionLockRepository,
    @Inject(INVOICE_REFUND_DI_TOKEN.REPOSITORY)
    private readonly refunds: InvoiceRefundRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    @Inject(INVOICE_COLLECTION_DI_TOKEN.PAYMENT_NOTIFICATION_OUTBOX)
    private readonly notifications: AdjustmentNotificationOutboxPort,
  ) {}

  async execute(command: ManualAdjustmentRecordCommand): Promise<LedgerEntry> {
    const { receiptId, actor, delta, idempotencyKey } = command;
    if (actor.status !== UserStatus.ACTIVE) {
      throw new ManualReceiptActorForbiddenException();
    }
    const landlordId = actor.id;

    const receipt = await this.receipts.findById(receiptId);
    if (receipt?.landlordId?.toLowerCase() !== landlordId.toLowerCase()) {
      throw new ReceiptNotFoundException();
    }
    if (receipt.source !== MoneyReceiptSource.MANUAL) {
      throw new AdjustmentNotAllowedException();
    }
    const allocation = await this.ledger.findAllocationByReceipt(receiptId);
    if (!allocation) {
      throw new ReceiptNotFoundException();
    }
    const invoiceId = allocation.invoiceId;
    // The total of an issued invoice never changes, so it is safe to read before locking.
    const invoice = await this.invoices.get(
      invoiceId,
      landlordId,
      InvoiceAction.WRITE,
    );

    const reason = command.reason.trim();
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ receiptId, delta: String(delta.value), reason }))
      .digest('hex');
    const idempotency = IdempotencyRecord.of(idempotencyKey, requestHash);

    try {
      return await this.unitOfWork.run(async (context) => {
        const lock = await this.invoiceLocks.getOrCreateForUpdate(
          invoiceId,
          allocation.landlordId,
          context,
        );
        const stored = await this.ledger.findByLandlordIdempotencyKey(
          landlordId,
          idempotencyKey,
          context,
        );
        if (stored) {
          return replay(stored, idempotency);
        }
        lock.assertCanAllocate();

        const locked = await this.ledger.findAllocationByReceiptForUpdate(
          receiptId,
          context,
        );
        if (!locked) {
          throw new ReceiptNotFoundException();
        }
        const current = await this.ledger.sumEffectiveByReceipt(
          receiptId,
          context,
        );
        const entry = LedgerEntry.adjust(locked, current, {
          delta,
          reason,
          actorId: actor.id,
          idempotency,
        });

        if (delta.isNegative()) {
          const refunded = await this.refunds.sumByInvoice(invoiceId, context);
          if (refunded > 0) {
            const collected =
              (await this.ledger.sumEffectiveByInvoice(invoiceId, context)) +
              delta.value;
            if (refunded > Math.max(collected - invoice.totalAmount, 0)) {
              throw new AdjustmentConflictsRefundException();
            }
          }
        }

        await this.ledger.append(entry, context);
        await this.notifications.appendAdjusted(entry, invoice, context);
        return entry;
      });
    } catch (error) {
      // A concurrent request with the same key committed first (possibly on another invoice).
      if (!(error instanceof LedgerIdempotencyConflictException)) {
        throw error;
      }
      const stored = await this.ledger.findByLandlordIdempotencyKey(
        landlordId,
        idempotencyKey,
      );
      if (!stored) {
        throw error;
      }
      return replay(stored, idempotency);
    }
  }
}

function replay(
  stored: LedgerEntry,
  idempotency: IdempotencyRecord,
): LedgerEntry {
  if (!stored.idempotency?.matches(idempotency.requestHash)) {
    throw new IdempotencyKeyReusedException();
  }
  return stored;
}
