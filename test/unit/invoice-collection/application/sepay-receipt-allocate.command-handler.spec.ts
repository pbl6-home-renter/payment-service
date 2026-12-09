import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { SepayReceiptAllocateCommand } from 'modules/invoice-collection/application/commands/sepay-receipt-allocate/sepay-receipt-allocate.command';
import { SepayReceiptAllocateCommandHandler } from 'modules/invoice-collection/application/commands/sepay-receipt-allocate/sepay-receipt-allocate.command.handler';
import { ReceiptAllocationOutcome } from 'modules/invoice-collection/domain/enums/receipt-allocation-outcome.enum';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { DependencyUnavailableException } from 'modules/invoice-context/domain/exceptions/dependency-unavailable.exception';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { MoneyReceiptReviewReason } from 'modules/money-receipt/domain/enums/money-receipt-review-reason.enum';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import { PaymentReference } from 'modules/payment-reference/domain/entities/payment-reference.entity';
import type { PaymentQrIssuanceRepository } from 'modules/payment-reference/domain/repositories/payment-qr-issuance.repository';
import type { PaymentReferenceRepository } from 'modules/payment-reference/domain/repositories/payment-reference.repository';
import { InvoiceCollectionLock } from 'modules/receipt-ledger/domain/entities/invoice-collection-lock.entity';
import type { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { AllocationSource } from 'modules/receipt-ledger/domain/enums/allocation-source.enum';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { ReceivingConnection } from 'modules/receiving-connection/domain/entities/receiving-connection.entity';
import { PaymentEnvironment } from 'modules/receiving-connection/domain/enums/payment-environment.enum';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';

const landlordId = generateUuid();
const invoiceId = generateUuid();
const AMOUNT = 1_100_000;

describe('SepayReceiptAllocateCommandHandler', () => {
  let connection: ReceivingConnection;
  let reference: PaymentReference;
  let receipt: MoneyReceipt;
  let lock: InvoiceCollectionLock;
  let entries: LedgerEntry[];
  let issued: boolean;
  let receipts: jest.Mocked<MoneyReceiptRepository>;
  let invoices: jest.Mocked<InvoiceContextReader>;
  let handler: SepayReceiptAllocateCommandHandler;

  function sepayReceipt(content: string | null = null): MoneyReceipt {
    return MoneyReceipt.recordSepay({
      providerTransactionId: String(Math.random()),
      providerAccountId: connection.providerAccountId,
      bankReference: 'FT' + Math.random(),
      amount: VndAmount.of(AMOUNT),
      occurredAt: new Date('2026-12-06T01:00:00Z'),
      paymentCode: content === null ? reference.code.value : null,
      rawPayload: { content },
      landlordId,
      receivingConnectionId: connection.id,
    });
  }

  const run = () =>
    handler.execute(new SepayReceiptAllocateCommand(receipt.id));

  beforeEach(() => {
    connection = ReceivingConnection.createVerified({
      landlordId,
      environment: PaymentEnvironment.SANDBOX,
      providerAccountId: generateUuid(),
      bankAccount: BankAccount.create({
        bankCode: 'MB',
        accountNumber: '0000006543',
        accountName: 'Fixture',
      }),
    });
    reference = PaymentReference.create({ invoiceId, landlordId });
    receipt = sepayReceipt();
    lock = InvoiceCollectionLock.open(invoiceId, landlordId);
    entries = [];
    issued = true;

    receipts = {
      findById: jest.fn(async () => receipt),
      findByIdForUpdate: jest.fn(async () => receipt),
      save: jest.fn(async () => undefined),
    } as unknown as jest.Mocked<MoneyReceiptRepository>;
    const references = {
      findByCode: jest.fn(async (code) =>
        code.equals(reference.code) ? reference : null,
      ),
    } as unknown as PaymentReferenceRepository;
    const issuances = {
      wasIssued: jest.fn(async () => issued),
    } as unknown as PaymentQrIssuanceRepository;
    const connections = {
      findById: jest.fn(async (id: Uuid) =>
        id === connection.id ? connection : null,
      ),
    } as unknown as ReceivingConnectionRepository;
    invoices = {
      get: jest.fn<
        ReturnType<InvoiceContextReader['get']>,
        Parameters<InvoiceContextReader['get']>
      >(async () => ({
        invoiceId,
        landlordId,
        totalAmount: 1_000_000,
        invoiceStatus: InvoiceStatus.ISSUED,
        tenantIds: [],
      })),
    };
    const ledger = {
      append: jest.fn(async (entry: LedgerEntry) => {
        entries.push(entry);
      }),
    } as unknown as LedgerEntryRepository;
    const invoiceLocks = {
      getOrCreateForUpdate: jest.fn(async () => lock),
    } as unknown as InvoiceCollectionLockRepository;
    const unitOfWork: IUnitOfWork = {
      run: (work) => work({} as never),
    } as IUnitOfWork;

    handler = new SepayReceiptAllocateCommandHandler(
      receipts,
      references,
      issuances,
      connections,
      invoices,
      ledger,
      invoiceLocks,
      unitOfWork,
      { appendReceived: jest.fn(async () => undefined) },
    );
  });

  it('allocates the full amount received, above the invoice total', async () => {
    expect(await run()).toEqual({
      receiptId: receipt.id,
      outcome: ReceiptAllocationOutcome.ALLOCATED,
    });
    expect(invoices.get).toHaveBeenCalledWith(
      invoiceId,
      landlordId,
      InvoiceAction.WRITE,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      receiptId: receipt.id,
      invoiceId,
      landlordId,
      amount: { value: AMOUNT },
      allocationSource: AllocationSource.AUTO,
      actorId: null,
      occurredAt: receipt.occurredAt,
    });
    expect(receipt.status).toBe(MoneyReceiptStatus.ALLOCATED);
  });

  it('matches a code found only in the transfer content', async () => {
    receipt = sepayReceipt(`MBVCB.1.${reference.code.value}.CT tu 0123`);
    expect((await run()).outcome).toBe(ReceiptAllocationOutcome.ALLOCATED);
  });

  it('returns the stored result on replay without writing again', async () => {
    await run();
    expect((await run()).outcome).toBe(ReceiptAllocationOutcome.ALLOCATED);
    expect(entries).toHaveLength(1);
    expect(receipts.save).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when another worker decided first', async () => {
    receipts.findByIdForUpdate.mockImplementationOnce(async () => {
      receipt.markAllocated();
      return receipt;
    });
    expect((await run()).outcome).toBe(ReceiptAllocationOutcome.ALLOCATED);
    expect(entries).toHaveLength(0);
    expect(receipts.save).not.toHaveBeenCalled();
  });

  it('holds the money while the invoice cancellation is reserved', async () => {
    lock.reserveVoid(generateUuid(), 0);
    expect((await run()).outcome).toBe(ReceiptAllocationOutcome.HELD);
    expect(receipt.reviewReason).toBe(MoneyReceiptReviewReason.INVOICE_CLOSING);
    expect(receipt.candidateInvoiceId).toBe(invoiceId);
    expect(entries).toHaveLength(0);
  });

  it('sends money for a voided invoice to review', async () => {
    const cancellationId = generateUuid();
    lock.reserveVoid(cancellationId, 0);
    lock.completeVoid(cancellationId, true);
    expect((await run()).outcome).toBe(ReceiptAllocationOutcome.NEEDS_REVIEW);
    expect(receipt.reviewReason).toBe(MoneyReceiptReviewReason.INVOICE_VOID);
    expect(entries).toHaveLength(0);
  });

  it.each([
    [
      'an unknown code',
      () => {
        reference = PaymentReference.create({ invoiceId, landlordId });
      },
      MoneyReceiptReviewReason.UNKNOWN_CODE,
    ],
    [
      'a code never shown with this account',
      () => {
        issued = false;
      },
      MoneyReceiptReviewReason.UNKNOWN_ACCOUNT,
    ],
    [
      'a void invoice in Tenancy',
      () => {
        invoices.get.mockResolvedValueOnce({
          invoiceId,
          landlordId,
          totalAmount: 1_000_000,
          invoiceStatus: InvoiceStatus.VOID,
          tenantIds: [],
        });
      },
      MoneyReceiptReviewReason.INVOICE_VOID,
    ],
    [
      'an invoice Tenancy hides from the landlord',
      () => {
        invoices.get.mockRejectedValueOnce(new InvoiceNotFoundException());
      },
      MoneyReceiptReviewReason.AMBIGUOUS,
    ],
  ])('sends %s to review', async (_case, arrange, reason) => {
    arrange();
    expect((await run()).outcome).toBe(ReceiptAllocationOutcome.NEEDS_REVIEW);
    expect(receipt.reviewReason).toBe(reason);
    expect(receipt.status).toBe(MoneyReceiptStatus.NEEDS_REVIEW);
    expect(entries).toHaveLength(0);
  });

  it('leaves the receipt awaiting a match when Tenancy is unavailable', async () => {
    invoices.get.mockRejectedValueOnce(new DependencyUnavailableException());
    await expect(run()).rejects.toBeInstanceOf(DependencyUnavailableException);
    expect(receipt.isAwaitingMatch()).toBe(true);
    expect(receipts.save).not.toHaveBeenCalled();

    expect((await run()).outcome).toBe(ReceiptAllocationOutcome.ALLOCATED);
  });

  it('skips a quarantined receipt', async () => {
    receipt = MoneyReceipt.recordSepay({
      providerTransactionId: '9',
      amount: VndAmount.of(AMOUNT),
      occurredAt: new Date(),
    });
    expect((await run()).outcome).toBe(ReceiptAllocationOutcome.QUARANTINED);
    expect(invoices.get).not.toHaveBeenCalled();
  });
});
