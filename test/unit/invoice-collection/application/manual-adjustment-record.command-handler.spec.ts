import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ManualAdjustmentRecordCommand } from 'modules/invoice-collection/application/commands/manual-adjustment-record/manual-adjustment-record.command';
import { ManualAdjustmentRecordCommandHandler } from 'modules/invoice-collection/application/commands/manual-adjustment-record/manual-adjustment-record.command.handler';
import { IdempotencyKeyReusedException } from 'modules/invoice-collection/domain/exceptions/idempotency-key-reused.exception';
import { ManualReceiptActorForbiddenException } from 'modules/invoice-collection/domain/exceptions/manual-receipt-actor-forbidden.exception';
import { ReceiptNotFoundException } from 'modules/invoice-collection/domain/exceptions/receipt-not-found.exception';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import type { InvoiceRefundRepository } from 'modules/invoice-refund/domain/repositories/invoice-refund.repository';
import { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { MoneyReceiptMethod } from 'modules/money-receipt/domain/enums/money-receipt-method.enum';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { IdempotencyRecord as ReceiptIdempotency } from 'modules/money-receipt/domain/value-objects/idempotency-record.vo';
import { VndAmount as ReceiptVndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import { InvoiceCollectionLock } from 'modules/receipt-ledger/domain/entities/invoice-collection-lock.entity';
import { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { AllocationSource } from 'modules/receipt-ledger/domain/enums/allocation-source.enum';
import { LedgerEntryKind } from 'modules/receipt-ledger/domain/enums/ledger-entry-kind.enum';
import { AdjustmentConflictsRefundException } from 'modules/receipt-ledger/domain/exceptions/adjustment-conflicts-refund.exception';
import { AdjustmentExceedsEffectiveAmountException } from 'modules/receipt-ledger/domain/exceptions/adjustment-exceeds-effective-amount.exception';
import { AdjustmentNotAllowedException } from 'modules/receipt-ledger/domain/exceptions/adjustment-not-allowed.exception';
import { InvoicePaymentClosingException } from 'modules/receipt-ledger/domain/exceptions/invoice-payment-closing.exception';
import { LedgerIdempotencyConflictException } from 'modules/receipt-ledger/domain/exceptions/ledger-idempotency-conflict.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { SignedVndAmount } from 'modules/receipt-ledger/domain/value-objects/signed-vnd-amount.vo';
import { VndAmount as LedgerVndAmount } from 'modules/receipt-ledger/domain/value-objects/vnd-amount.vo';

const landlordId = generateUuid();
const invoiceId = generateUuid();
const INVOICE_TOTAL = 3_000_000;
const RECEIPT_AMOUNT = 1_000_000;

const active = {
  id: landlordId,
  role: UserRole.LANDLORD,
  status: UserStatus.ACTIVE,
};

function manualReceipt(owner: Uuid = landlordId): MoneyReceipt {
  return MoneyReceipt.recordManual({
    landlordId: owner,
    createdByUserId: owner,
    method: MoneyReceiptMethod.CASH,
    amount: ReceiptVndAmount.of(RECEIPT_AMOUNT),
    occurredAt: new Date('2026-12-01T02:00:00Z'),
    note: 'Cash',
    idempotency: ReceiptIdempotency.of(generateUuid(), 'a'.repeat(64)),
  });
}

function sepayReceipt(): MoneyReceipt {
  return MoneyReceipt.recordSepay({
    providerTransactionId: '123',
    amount: ReceiptVndAmount.of(RECEIPT_AMOUNT),
    occurredAt: new Date('2026-12-01T02:00:00Z'),
    landlordId,
    receivingConnectionId: generateUuid(),
  });
}

describe('ManualAdjustmentRecordCommandHandler', () => {
  let entries: LedgerEntry[];
  let receipt: MoneyReceipt;
  let refunded: number;
  let lock: InvoiceCollectionLock;
  let ledger: jest.Mocked<LedgerEntryRepository>;
  let handler: ManualAdjustmentRecordCommandHandler;

  const sum = (pick: (e: LedgerEntry) => boolean) =>
    entries.filter(pick).reduce((total, e) => total + e.amount.value, 0);

  function allocate(
    target: MoneyReceipt,
    source = AllocationSource.MANUAL_RECEIPT,
  ) {
    entries.push(
      LedgerEntry.allocate({
        receiptId: target.id,
        invoiceId,
        landlordId,
        amount: LedgerVndAmount.of(target.amount.value),
        source,
        occurredAt: target.occurredAt,
        actorId: source === AllocationSource.AUTO ? null : landlordId,
      }),
    );
  }

  function command(
    delta: number,
    key: Uuid = generateUuid(),
    reason = 'Counted wrong',
    actor = active,
  ) {
    return new ManualAdjustmentRecordCommand(
      receipt.id,
      actor,
      SignedVndAmount.of(delta),
      reason,
      key,
    );
  }

  beforeEach(() => {
    entries = [];
    refunded = 0;
    receipt = manualReceipt();
    allocate(receipt);
    lock = InvoiceCollectionLock.open(invoiceId, landlordId);

    const findAllocation = (receiptId: Uuid, _context?: unknown) =>
      Promise.resolve(
        entries.find(
          (e) =>
            e.receiptId === receiptId && e.kind === LedgerEntryKind.ALLOCATION,
        ) ?? null,
      );
    ledger = {
      append: jest.fn((entry: LedgerEntry) => {
        if (
          entries.some(
            (e) =>
              e.idempotency?.key === entry.idempotency?.key &&
              entry.idempotency,
          )
        ) {
          return Promise.reject(new LedgerIdempotencyConflictException());
        }
        entries.push(entry);
        return Promise.resolve();
      }),
      findAllocationByReceipt: jest.fn(findAllocation),
      findAllocationByReceiptForUpdate: jest.fn(findAllocation),
      sumEffectiveByReceipt: jest.fn((id: Uuid) =>
        Promise.resolve(sum((e) => e.receiptId === id)),
      ),
      sumEffectiveByInvoice: jest.fn((id: Uuid) =>
        Promise.resolve(sum((e) => e.invoiceId === id)),
      ),
      findByLandlordIdempotencyKey: jest.fn((owner: Uuid, key: Uuid) =>
        Promise.resolve(
          entries.find(
            (e) => e.landlordId === owner && e.idempotency?.key === key,
          ) ?? null,
        ),
      ),
    } as unknown as jest.Mocked<LedgerEntryRepository>;
    const receipts = {
      findById: jest.fn((id: Uuid) =>
        Promise.resolve(id === receipt.id ? receipt : null),
      ),
    } as unknown as MoneyReceiptRepository;
    const locks = {
      getOrCreateForUpdate: jest.fn(() => Promise.resolve(lock)),
    } as unknown as InvoiceCollectionLockRepository;
    const refunds = {
      sumByInvoice: jest.fn(() => Promise.resolve(refunded)),
    } as unknown as InvoiceRefundRepository;
    const invoices: InvoiceContextReader = {
      get: jest.fn().mockResolvedValue({
        invoiceId,
        totalAmount: INVOICE_TOTAL,
        invoiceStatus: InvoiceStatus.ISSUED,
        landlordId,
        tenantIds: [],
      }),
    };
    const unitOfWork = {
      run: jest.fn((work: (context: unknown) => Promise<unknown>) => work({})),
    } as unknown as IUnitOfWork;

    handler = new ManualAdjustmentRecordCommandHandler(
      invoices,
      receipts,
      ledger,
      locks,
      refunds,
      unitOfWork,
      { appendAdjusted: jest.fn(async () => undefined) },
    );
  });

  it('appends positive and negative adjustments without touching the allocation', async () => {
    const up = await handler.execute(command(200_000));
    const down = await handler.execute(command(-500_000));

    expect(up.kind).toBe(LedgerEntryKind.ADJUSTMENT);
    expect(up.amount.value).toBe(200_000);
    expect(down.amount.value).toBe(-500_000);
    expect(down.actorId).toBe(landlordId);
    expect(down.reason).toBe('Counted wrong');
    expect(entries).toHaveLength(3);
    expect(entries[0].amount.value).toBe(RECEIPT_AMOUNT);
    expect(sum((e) => e.receiptId === receipt.id)).toBe(700_000);
  });

  it('allows reducing a receipt to 0 but not below', async () => {
    await handler.execute(command(-RECEIPT_AMOUNT));
    await expect(handler.execute(command(-1))).rejects.toBeInstanceOf(
      AdjustmentExceedsEffectiveAmountException,
    );
    expect(sum((e) => e.receiptId === receipt.id)).toBe(0);
  });

  it('refuses SePay receipts', async () => {
    receipt = sepayReceipt();
    allocate(receipt, AllocationSource.AUTO);
    await expect(handler.execute(command(-1))).rejects.toBeInstanceOf(
      AdjustmentNotAllowedException,
    );
    expect(ledger.append).not.toHaveBeenCalled();
  });

  it('hides receipts of another landlord', async () => {
    receipt = manualReceipt(generateUuid());
    await expect(handler.execute(command(-1))).rejects.toBeInstanceOf(
      ReceiptNotFoundException,
    );
  });

  it('refuses a locked landlord', async () => {
    await expect(
      handler.execute(
        command(-1, generateUuid(), 'x', {
          ...active,
          status: UserStatus.LOCKED,
        }),
      ),
    ).rejects.toBeInstanceOf(ManualReceiptActorForbiddenException);
  });

  it('refuses while the invoice cancellation is pending', async () => {
    lock.reserveVoid(generateUuid(), 0);
    await expect(handler.execute(command(-1))).rejects.toBeInstanceOf(
      InvoicePaymentClosingException,
    );
  });

  it('replays the same key and payload, rejects a different payload', async () => {
    const key = generateUuid();
    const first = await handler.execute(command(-100_000, key));
    const again = await handler.execute(
      command(-100_000, key, '  Counted wrong  '),
    );

    expect(again.id).toBe(first.id);
    expect(entries).toHaveLength(2);
    await expect(
      handler.execute(command(-200_000, key)),
    ).rejects.toBeInstanceOf(IdempotencyKeyReusedException);
  });

  it('replays an entry stored by a concurrent request with the same key', async () => {
    const key = generateUuid();
    const first = await handler.execute(command(-100_000, key));
    // The concurrent request did not see the row inside its own transaction.
    ledger.findByLandlordIdempotencyKey.mockResolvedValueOnce(null);

    const again = await handler.execute(command(-100_000, key));
    expect(again.id).toBe(first.id);
  });

  it('keeps refunds within the excess left after a reduction', async () => {
    // Collected 3.5M on a 3M invoice; 400k of the 500k excess was refunded.
    const other = manualReceipt();
    entries.push(
      LedgerEntry.allocate({
        receiptId: other.id,
        invoiceId,
        landlordId,
        amount: LedgerVndAmount.of(2_500_000),
        source: AllocationSource.MANUAL_RECEIPT,
        occurredAt: other.occurredAt,
        actorId: landlordId,
      }),
    );
    refunded = 400_000;

    await expect(handler.execute(command(-100_001))).rejects.toBeInstanceOf(
      AdjustmentConflictsRefundException,
    );
    await expect(handler.execute(command(-100_000))).resolves.toBeInstanceOf(
      LedgerEntry,
    );
    await expect(handler.execute(command(50_000))).resolves.toBeInstanceOf(
      LedgerEntry,
    );
  });
});
