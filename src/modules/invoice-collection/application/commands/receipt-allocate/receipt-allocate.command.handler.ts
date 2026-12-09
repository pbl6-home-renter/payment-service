import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import type { TransactionContext } from 'shared/domain/repositories/transaction-context';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import type { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { MoneyReceiptSource } from 'modules/money-receipt/domain/enums/money-receipt-source.enum';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import { ReceiptAlreadyAllocatedException } from 'modules/money-receipt/domain/exceptions/receipt-already-allocated.exception';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { AllocationSource } from 'modules/receipt-ledger/domain/enums/allocation-source.enum';
import { InvoiceNotIssuedException } from 'modules/receipt-ledger/domain/exceptions/invoice-not-issued.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { VndAmount } from 'modules/receipt-ledger/domain/value-objects/vnd-amount.vo';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { RECEIVING_CONNECTION_DI_TOKEN } from 'modules/receiving-connection/receiving-connection.di-token';
import { INVOICE_COLLECTION_DI_TOKEN } from '../../../invoice-collection.di-token';
import type { PaymentNotificationOutboxPort } from '../../ports/payment-notification-outbox.port';
import { ReceiptAllocationActorForbiddenException } from '../../../domain/exceptions/receipt-allocation-actor-forbidden.exception';
import { ReceiptNotFoundException } from '../../../domain/exceptions/receipt-not-found.exception';
import { ReceiptAllocateCommand } from './receipt-allocate.command';

@CommandHandler(ReceiptAllocateCommand)
export class ReceiptAllocateCommandHandler implements ICommandHandler<
  ReceiptAllocateCommand,
  MoneyReceipt
> {
  constructor(
    @Inject(MONEY_RECEIPT_DI_TOKEN.REPOSITORY)
    private readonly receipts: MoneyReceiptRepository,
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

  async execute(command: ReceiptAllocateCommand): Promise<MoneyReceipt> {
    const { actor, receiptId, invoiceId, reason } = command;
    if (
      actor.role !== UserRole.LANDLORD ||
      actor.status !== UserStatus.ACTIVE
    ) {
      throw new ReceiptAllocationActorForbiddenException();
    }
    const landlordId = actor.id;
    await this.ownedReviewReceipt(
      await this.receipts.findById(receiptId),
      landlordId,
    );

    const invoice = await this.invoices.get(
      invoiceId,
      landlordId,
      InvoiceAction.WRITE,
    );
    if (invoice.landlordId?.toLowerCase() !== landlordId.toLowerCase()) {
      throw new InvoiceNotFoundException();
    }

    return this.unitOfWork.run(async (context) => {
      // Match the ledger write order: invoice lock before the receipt row.
      const lock = await this.invoiceLocks.getOrCreateForUpdate(
        invoiceId,
        landlordId,
        context,
      );
      const receipt = await this.ownedReviewReceipt(
        await this.receipts.findByIdForUpdate(receiptId, context),
        landlordId,
        context,
      );
      if (lock.landlordId.toLowerCase() !== landlordId.toLowerCase()) {
        throw new InvoiceNotFoundException();
      }
      if (invoice.invoiceStatus !== InvoiceStatus.ISSUED) {
        throw new InvoiceNotIssuedException();
      }
      lock.assertCanAllocate();

      await this.ledger.append(
        LedgerEntry.allocate({
          receiptId: receipt.id,
          invoiceId,
          landlordId,
          amount: VndAmount.of(receipt.amount.value),
          source: AllocationSource.REVIEW,
          occurredAt: receipt.occurredAt,
          actorId: actor.id,
          reason,
        }),
        context,
      );
      receipt.markAllocated();
      await this.receipts.save(receipt, context);
      await this.notifications.appendReceived(receipt, invoice, context);
      return receipt;
    });
  }

  private async ownedReviewReceipt(
    receipt: MoneyReceipt | null,
    landlordId: Uuid,
    context?: TransactionContext,
  ): Promise<MoneyReceipt> {
    if (
      !receipt ||
      receipt.source !== MoneyReceiptSource.SEPAY ||
      receipt.landlordId?.toLowerCase() !== landlordId.toLowerCase() ||
      !receipt.receivingConnectionId ||
      receipt.status === MoneyReceiptStatus.QUARANTINED
    ) {
      throw new ReceiptNotFoundException();
    }
    const connection = await this.connections.findById(
      receipt.receivingConnectionId,
      context,
    );
    if (connection?.landlordId.toLowerCase() !== landlordId.toLowerCase()) {
      throw new ReceiptNotFoundException();
    }
    if (receipt.status === MoneyReceiptStatus.ALLOCATED) {
      throw new ReceiptAlreadyAllocatedException();
    }
    return receipt;
  }
}
