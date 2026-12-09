import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceVoidCompleteCommand } from 'modules/invoice-collection/application/commands/invoice-void-complete/invoice-void-complete.command';
import { InvoiceVoidCompleteCommandHandler } from 'modules/invoice-collection/application/commands/invoice-void-complete/invoice-void-complete.command.handler';
import { VoidCompletionStatus } from 'modules/invoice-collection/domain/enums/void-completion-status.enum';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { DependencyUnavailableException } from 'modules/invoice-context/domain/exceptions/dependency-unavailable.exception';
import { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { MoneyReceiptReviewReason } from 'modules/money-receipt/domain/enums/money-receipt-review-reason.enum';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import { InvoiceCollectionLock } from 'modules/receipt-ledger/domain/entities/invoice-collection-lock.entity';
import type { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { AllocationSource } from 'modules/receipt-ledger/domain/enums/allocation-source.enum';
import { InvoiceCollectionState } from 'modules/receipt-ledger/domain/enums/invoice-collection-state.enum';
import { CancellationNotReservedException } from 'modules/receipt-ledger/domain/exceptions/cancellation-not-reserved.exception';
import { VoidOutcomeConflictException } from 'modules/receipt-ledger/domain/exceptions/void-outcome-conflict.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';

const landlordId = generateUuid();
const invoiceId = generateUuid();
const AMOUNT = 1_200_000;

function heldReceipt(): MoneyReceipt {
  const receipt = MoneyReceipt.recordSepay({
    providerTransactionId: String(Math.random()),
    providerAccountId: generateUuid(),
    bankReference: 'FT' + Math.random(),
    amount: VndAmount.of(AMOUNT),
    occurredAt: new Date('2026-12-06T01:00:00Z'),
    paymentCode: 'RTFABCDE12345',
    rawPayload: {},
    landlordId,
    receivingConnectionId: generateUuid(),
  });
  receipt.holdForInvoice(invoiceId);
  return receipt;
}

describe('InvoiceVoidCompleteCommandHandler', () => {
  let lock: InvoiceCollectionLock | null;
  let cancellationId: Uuid;
  let held: MoneyReceipt[];
  let entries: LedgerEntry[];
  let invoiceStatus: InvoiceStatus;
  let invoices: jest.Mocked<InvoiceContextReader>;
  let receipts: jest.Mocked<MoneyReceiptRepository>;
  let handler: InvoiceVoidCompleteCommandHandler;

  const complete = (succeeded: boolean, id: Uuid = cancellationId) =>
    handler.execute(new InvoiceVoidCompleteCommand(invoiceId, id, succeeded));

  beforeEach(() => {
    cancellationId = generateUuid();
    lock = InvoiceCollectionLock.open(invoiceId, landlordId);
    lock.reserveVoid(cancellationId, 0);
    held = [heldReceipt(), heldReceipt()];
    entries = [];
    invoiceStatus = InvoiceStatus.ISSUED;

    const invoiceLocks = {
      findByInvoiceId: jest.fn(async () => lock),
      getOrCreateForUpdate: jest.fn(async () => lock),
      save: jest.fn(async () => undefined),
    } as unknown as InvoiceCollectionLockRepository;
    const ledger = {
      append: jest.fn(async (entry: LedgerEntry) => {
        entries.push(entry);
      }),
    } as unknown as LedgerEntryRepository;
    receipts = {
      findHeldForInvoiceForUpdate: jest.fn(async () =>
        held.filter((receipt) => receipt.candidateInvoiceId === invoiceId),
      ),
      save: jest.fn(async () => undefined),
    } as unknown as jest.Mocked<MoneyReceiptRepository>;
    invoices = {
      get: jest.fn<
        ReturnType<InvoiceContextReader['get']>,
        Parameters<InvoiceContextReader['get']>
      >(async () => ({
        invoiceId,
        landlordId,
        totalAmount: 1_000_000,
        invoiceStatus,
        tenantIds: [],
      })),
    };
    const unitOfWork = {
      run: (work) => work({} as never),
    } as IUnitOfWork;

    handler = new InvoiceVoidCompleteCommandHandler(
      invoiceLocks,
      ledger,
      receipts,
      invoices,
      unitOfWork,
      { appendReceived: jest.fn(async () => undefined) },
    );
  });

  it('voids collection and sends held money to review', async () => {
    expect(await complete(true)).toEqual({
      status: VoidCompletionStatus.COMPLETED,
    });
    expect(lock?.state).toBe(InvoiceCollectionState.VOIDED);
    expect(invoices.get).not.toHaveBeenCalled();
    expect(entries).toHaveLength(0);
    for (const receipt of held) {
      expect(receipt.status).toBe(MoneyReceiptStatus.NEEDS_REVIEW);
      expect(receipt.reviewReason).toBe(MoneyReceiptReviewReason.INVOICE_VOID);
      expect(receipt.candidateInvoiceId).toBeNull();
    }
  });

  it('releases after Tenancy confirms issued and allocates the full held amounts', async () => {
    expect(await complete(false)).toEqual({
      status: VoidCompletionStatus.RELEASED,
    });
    expect(invoices.get).toHaveBeenCalledWith(
      invoiceId,
      landlordId,
      InvoiceAction.READ,
    );
    expect(lock?.state).toBe(InvoiceCollectionState.OPEN);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      receiptId: held[0].id,
      invoiceId,
      landlordId,
      amount: { value: AMOUNT },
      allocationSource: AllocationSource.AUTO,
      actorId: null,
      occurredAt: held[0].occurredAt,
    });
    expect(held.every((r) => r.status === MoneyReceiptStatus.ALLOCATED)).toBe(
      true,
    );
  });

  it('keeps the reservation when Tenancy says the invoice is void', async () => {
    invoiceStatus = InvoiceStatus.VOID;
    await expect(complete(false)).rejects.toThrow(VoidOutcomeConflictException);
    expect(lock?.state).toBe(InvoiceCollectionState.VOID_PENDING);
    expect(entries).toHaveLength(0);
  });

  it('keeps the reservation when Tenancy is unavailable', async () => {
    invoices.get.mockRejectedValueOnce(new DependencyUnavailableException());
    await expect(complete(false)).rejects.toThrow(
      DependencyUnavailableException,
    );
    expect(lock?.state).toBe(InvoiceCollectionState.VOID_PENDING);
  });

  it('changes nothing when the same outcome is repeated', async () => {
    await complete(false);
    expect(await complete(false)).toEqual({
      status: VoidCompletionStatus.RELEASED,
    });
    expect(entries).toHaveLength(2);
    expect(invoices.get).toHaveBeenCalledTimes(1);
    expect(receipts.findHeldForInvoiceForUpdate).toHaveBeenCalledTimes(1);
  });

  it('refuses the opposite outcome after finalizing', async () => {
    await complete(true);
    await expect(complete(false)).rejects.toThrow(VoidOutcomeConflictException);
    expect(lock?.state).toBe(InvoiceCollectionState.VOIDED);
  });

  it('refuses a cancellation that does not hold the invoice', async () => {
    await expect(complete(true, generateUuid())).rejects.toThrow(
      CancellationNotReservedException,
    );
    lock = null;
    await expect(complete(true)).rejects.toThrow(
      CancellationNotReservedException,
    );
  });
});
