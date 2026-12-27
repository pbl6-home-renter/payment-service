import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import { MoneyReceiptMethod } from 'modules/money-receipt/domain/enums/money-receipt-method.enum';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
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
import { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { IdempotencyRecord } from 'modules/money-receipt/domain/value-objects/idempotency-record.vo';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { AllocationSource } from 'modules/receipt-ledger/domain/enums/allocation-source.enum';
import { InvoiceNotIssuedException } from 'modules/receipt-ledger/domain/exceptions/invoice-not-issued.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { VndAmount as LedgerVndAmount } from 'modules/receipt-ledger/domain/value-objects/vnd-amount.vo';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import { INVOICE_COLLECTION_DI_TOKEN } from '../../../invoice-collection.di-token';
import type { PaymentNotificationOutboxPort } from '../../ports/payment-notification-outbox.port';
import { IdempotencyKeyReusedException } from '../../../domain/exceptions/idempotency-key-reused.exception';
import { ManualReceiptActorForbiddenException } from '../../../domain/exceptions/manual-receipt-actor-forbidden.exception';
import { ManualReceiptRecordCommand } from './manual-receipt-record.command';

@CommandHandler(ManualReceiptRecordCommand)
export class ManualReceiptRecordCommandHandler implements ICommandHandler<
  ManualReceiptRecordCommand,
  MoneyReceipt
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
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
    @Inject(INVOICE_COLLECTION_DI_TOKEN.PAYMENT_NOTIFICATION_OUTBOX)
    private readonly notifications: PaymentNotificationOutboxPort,
  ) {}

  async execute(command: ManualReceiptRecordCommand): Promise<MoneyReceipt> {
    const { invoiceId, actor, amount, method, occurredAt, idempotencyKey } =
      command;
    if (actor.status !== UserStatus.ACTIVE) {
      throw new ManualReceiptActorForbiddenException();
    }

    const invoice = await this.invoices.get(
      invoiceId,
      actor.id,
      InvoiceAction.WRITE,
    );
    const landlordId = actor.id;
    if (invoice.landlordId?.toLowerCase() !== landlordId.toLowerCase()) {
      throw new InvoiceNotFoundException();
    }

    const note = command.note.trim();
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          invoiceId,
          amount: String(amount.value),
          method,
          occurredAt: occurredAt.toISOString(),
          note,
          acknowledgedOutsideSepay: command.acknowledgedOutsideSepay,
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
      const { receipt, inserted } = await this.receipts.insertOnce(
        MoneyReceipt.recordManual({
          landlordId,
          createdByUserId: actor.id,
          method,
          amount,
          occurredAt,
          note,
          idempotency,
        }),
        context,
      );

      // A committed replay keeps its original result even if the invoice has since closed.
      if (!inserted) {
        if (!receipt.idempotency?.matches(idempotency.requestHash)) {
          throw new IdempotencyKeyReusedException();
        }
        return receipt;
      }

      if (invoice.invoiceStatus !== InvoiceStatus.ISSUED) {
        throw new InvoiceNotIssuedException();
      }
      lock.assertCanAllocate();

      await this.allocate(receipt, invoice, landlordId, context);
      return receipt;
    });
  }

  async settleRemainder(invoiceId: Uuid, landlordId: Uuid): Promise<void> {
    const invoice = await this.invoices.get(
      invoiceId,
      landlordId,
      InvoiceAction.WRITE,
    );
    if (invoice.landlordId?.toLowerCase() !== landlordId.toLowerCase())
      throw new InvoiceNotFoundException();
    if (invoice.invoiceStatus !== InvoiceStatus.ISSUED)
      throw new InvoiceNotIssuedException();

    await this.unitOfWork.run(async (context) => {
      const lock = await this.invoiceLocks.getOrCreateForUpdate(
        invoiceId,
        landlordId,
        context,
      );
      lock.assertCanAllocate();
      const collected = await this.ledger.sumEffectiveByInvoice(
        invoiceId,
        context,
      );
      const remaining = invoice.totalAmount - collected;
      if (remaining <= 0) return;
      const requestHash = createHash('sha256')
        .update(JSON.stringify({ invoiceId, remaining }))
        .digest('hex');
      const { receipt } = await this.receipts.insertOnce(
        MoneyReceipt.recordManual({
          landlordId,
          createdByUserId: landlordId,
          amount: VndAmount.of(remaining),
          method: MoneyReceiptMethod.MANUAL_UNSPECIFIED,
          occurredAt: new Date(),
          note: 'Full collection confirmed by the landlord through mark-paid',
          idempotency: IdempotencyRecord.of(generateUuid(), requestHash),
        }),
        context,
      );
      await this.allocate(receipt, invoice, landlordId, context);
    });
  }

  private async allocate(
    receipt: MoneyReceipt,
    invoice: InvoiceContext,
    landlordId: Uuid,
    context: TransactionContext,
  ): Promise<void> {
    await this.ledger.append(
      LedgerEntry.allocate({
        receiptId: receipt.id,
        invoiceId: invoice.invoiceId,
        landlordId,
        amount: LedgerVndAmount.of(receipt.amount.value),
        source: AllocationSource.MANUAL_RECEIPT,
        occurredAt: receipt.occurredAt,
        actorId: landlordId,
      }),
      context,
    );
    receipt.markAllocated();
    await this.receipts.save(receipt, context);
    await this.notifications.appendReceived(receipt, invoice, context);
  }
}
