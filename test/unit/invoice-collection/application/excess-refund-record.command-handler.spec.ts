import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ExcessRefundRecordCommand } from 'modules/invoice-collection/application/commands/excess-refund-record/excess-refund-record.command';
import { ExcessRefundRecordCommandHandler } from 'modules/invoice-collection/application/commands/excess-refund-record/excess-refund-record.command.handler';
import { IdempotencyKeyReusedException } from 'modules/invoice-collection/domain/exceptions/idempotency-key-reused.exception';
import { ManualReceiptActorForbiddenException } from 'modules/invoice-collection/domain/exceptions/manual-receipt-actor-forbidden.exception';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { InvoiceRefund } from 'modules/invoice-refund/domain/entities/invoice-refund.entity';
import { RefundExceedsExcessException } from 'modules/invoice-refund/domain/exceptions/refund-exceeds-excess.exception';
import type { InvoiceRefundRepository } from 'modules/invoice-refund/domain/repositories/invoice-refund.repository';
import { IdempotencyRecord } from 'modules/invoice-refund/domain/value-objects/idempotency-record.vo';
import { VndAmount } from 'modules/invoice-refund/domain/value-objects/vnd-amount.vo';
import { InvoiceCollectionLock } from 'modules/receipt-ledger/domain/entities/invoice-collection-lock.entity';
import { InvoiceNotIssuedException } from 'modules/receipt-ledger/domain/exceptions/invoice-not-issued.exception';
import { InvoicePaymentClosingException } from 'modules/receipt-ledger/domain/exceptions/invoice-payment-closing.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';

const landlordId = generateUuid();
const invoiceId = generateUuid();
const INVOICE_TOTAL = 3_000_000;
const COLLECTED = 3_100_000;
const OCCURRED_AT = new Date('2026-12-05T03:00:00Z');

const active = {
  id: landlordId,
  role: UserRole.LANDLORD,
  status: UserStatus.ACTIVE,
};

describe('ExcessRefundRecordCommandHandler', () => {
  let stored: InvoiceRefund[];
  let collected: number;
  let invoiceStatus: InvoiceStatus;
  let invoiceOwner: Uuid;
  let lock: InvoiceCollectionLock;
  let refunds: jest.Mocked<InvoiceRefundRepository>;
  let handler: ExcessRefundRecordCommandHandler;
  const notifications = { appendRefunded: jest.fn(async () => undefined) };

  function command(
    amount: number,
    key: Uuid = generateUuid(),
    reason = 'Returned the overpayment in cash',
    actor = active,
  ) {
    return new ExcessRefundRecordCommand(
      invoiceId,
      actor,
      VndAmount.of(amount),
      OCCURRED_AT,
      reason,
      key,
    );
  }

  beforeEach(() => {
    stored = [];
    collected = COLLECTED;
    invoiceStatus = InvoiceStatus.ISSUED;
    invoiceOwner = landlordId;
    lock = InvoiceCollectionLock.open(invoiceId, landlordId);
    notifications.appendRefunded.mockClear();

    const findByKey = (owner: Uuid, key: Uuid) =>
      stored.find((r) => r.landlordId === owner && r.idempotency.key === key) ??
      null;
    refunds = {
      insertOnce: jest.fn((refund: InvoiceRefund) => {
        const existing = findByKey(refund.landlordId, refund.idempotency.key);
        if (existing) {
          return Promise.resolve({ refund: existing, inserted: false });
        }
        stored.push(refund);
        return Promise.resolve({ refund, inserted: true });
      }),
      findByLandlordIdempotencyKey: jest.fn((owner: Uuid, key: Uuid) =>
        Promise.resolve(findByKey(owner, key)),
      ),
      sumByInvoice: jest.fn((id: Uuid) =>
        Promise.resolve(
          stored
            .filter((r) => r.invoiceId === id)
            .reduce((total, r) => total + r.amount.value, 0),
        ),
      ),
    };
    const ledger = {
      sumEffectiveByInvoice: jest.fn(() => Promise.resolve(collected)),
    } as unknown as LedgerEntryRepository;
    const locks = {
      getOrCreateForUpdate: jest.fn(() => Promise.resolve(lock)),
    } as unknown as InvoiceCollectionLockRepository;
    const invoices: InvoiceContextReader = {
      get: jest.fn(() =>
        Promise.resolve({
          invoiceId,
          totalAmount: INVOICE_TOTAL,
          invoiceStatus,
          landlordId: invoiceOwner,
          tenantIds: [],
        }),
      ),
    };
    const unitOfWork = {
      run: jest.fn((work: (context: unknown) => Promise<unknown>) => work({})),
    } as unknown as IUnitOfWork;

    handler = new ExcessRefundRecordCommandHandler(
      invoices,
      ledger,
      locks,
      refunds,
      unitOfWork,
      notifications,
    );
  });

  it('records a refund of the whole excess with actor, time and reason', async () => {
    const refund = await handler.execute(
      command(100_000, generateUuid(), '  Returned in cash  '),
    );

    expect(refund.invoiceId).toBe(invoiceId);
    expect(refund.landlordId).toBe(landlordId);
    expect(refund.actorId).toBe(landlordId);
    expect(refund.amount.value).toBe(100_000);
    expect(refund.occurredAt).toEqual(OCCURRED_AT);
    expect(refund.reason).toBe('Returned in cash');
    expect(stored).toHaveLength(1);
  });

  it('rejects a refund above the excess', async () => {
    await expect(handler.execute(command(100_001))).rejects.toBeInstanceOf(
      RefundExceedsExcessException,
    );
    expect(refunds.insertOnce).not.toHaveBeenCalled();
  });

  it('counts earlier refunds against the excess', async () => {
    await handler.execute(command(60_000));

    await expect(handler.execute(command(50_000))).rejects.toBeInstanceOf(
      RefundExceedsExcessException,
    );
    await handler.execute(command(40_000));
    await expect(handler.execute(command(1))).rejects.toBeInstanceOf(
      RefundExceedsExcessException,
    );
    expect(stored.map((r) => r.amount.value)).toEqual([60_000, 40_000]);
  });

  it('rejects any refund when nothing was overpaid', async () => {
    collected = INVOICE_TOTAL;

    await expect(handler.execute(command(1))).rejects.toBeInstanceOf(
      RefundExceedsExcessException,
    );
  });

  it('replays the same key and payload without a second record, even after the excess is used', async () => {
    const key = generateUuid();
    const first = await handler.execute(command(100_000, key));
    const again = await handler.execute(command(100_000, key));

    expect(again.id).toBe(first.id);
    expect(stored).toHaveLength(1);
    expect(refunds.insertOnce).toHaveBeenCalledTimes(1);
    expect(notifications.appendRefunded).toHaveBeenCalledTimes(1);
  });

  it('rejects the same key with a different payload', async () => {
    const key = generateUuid();
    await handler.execute(command(50_000, key));

    await expect(handler.execute(command(40_000, key))).rejects.toBeInstanceOf(
      IdempotencyKeyReusedException,
    );
    await expect(
      handler.execute(command(50_000, key, 'Another reason')),
    ).rejects.toBeInstanceOf(IdempotencyKeyReusedException);
  });

  it('rejects a key committed meanwhile by a request on another invoice', async () => {
    const key = generateUuid();
    const otherInvoiceRefund = InvoiceRefund.record({
      invoiceId: generateUuid(),
      landlordId,
      amount: VndAmount.of(10_000),
      occurredAt: OCCURRED_AT,
      actorId: landlordId,
      reason: 'Other invoice',
      idempotency: IdempotencyRecord.of(key, 'b'.repeat(64)),
    });
    // Not visible to the idempotency lookup, only to the insert (race).
    refunds.insertOnce.mockResolvedValueOnce({
      refund: otherInvoiceRefund,
      inserted: false,
    });

    await expect(handler.execute(command(10_000, key))).rejects.toBeInstanceOf(
      IdempotencyKeyReusedException,
    );
    expect(notifications.appendRefunded).not.toHaveBeenCalled();
  });

  it('refuses a landlord who is not active', async () => {
    await expect(
      handler.execute(
        command(10_000, generateUuid(), 'Reason', {
          ...active,
          status: UserStatus.LOCKED,
        }),
      ),
    ).rejects.toBeInstanceOf(ManualReceiptActorForbiddenException);
    expect(refunds.insertOnce).not.toHaveBeenCalled();
  });

  it('hides an invoice owned by another landlord', async () => {
    invoiceOwner = generateUuid();

    await expect(handler.execute(command(10_000))).rejects.toBeInstanceOf(
      InvoiceNotFoundException,
    );
  });

  it('refuses an invoice that is not issued', async () => {
    invoiceStatus = InvoiceStatus.VOID;

    await expect(handler.execute(command(10_000))).rejects.toBeInstanceOf(
      InvoiceNotIssuedException,
    );
  });

  it('refuses while a cancellation holds the invoice', async () => {
    collected = 0;
    lock.reserveVoid(generateUuid(), 0);

    await expect(handler.execute(command(10_000))).rejects.toBeInstanceOf(
      InvoicePaymentClosingException,
    );
  });
});
