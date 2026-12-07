import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceVoidReserveCommand } from 'modules/invoice-collection/application/commands/invoice-void-reserve/invoice-void-reserve.command';
import { InvoiceVoidReserveCommandHandler } from 'modules/invoice-collection/application/commands/invoice-void-reserve/invoice-void-reserve.command.handler';
import { VoidReservationStatus } from 'modules/invoice-collection/domain/enums/void-reservation-status.enum';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { InvoiceCollectionLock } from 'modules/receipt-ledger/domain/entities/invoice-collection-lock.entity';
import { InvoiceCollectionState } from 'modules/receipt-ledger/domain/enums/invoice-collection-state.enum';
import { InvoiceHasReceiptsException } from 'modules/receipt-ledger/domain/exceptions/invoice-has-receipts.exception';
import { InvoicePaymentClosingException } from 'modules/receipt-ledger/domain/exceptions/invoice-payment-closing.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';

const landlordId = generateUuid();
const invoiceId = generateUuid();

describe('InvoiceVoidReserveCommandHandler', () => {
  let lock: InvoiceCollectionLock;
  let collected: number;
  let invoiceLocks: jest.Mocked<InvoiceCollectionLockRepository>;
  let handler: InvoiceVoidReserveCommandHandler;

  const reserve = (cancellationId = generateUuid(), landlord = landlordId) =>
    handler.execute(
      new InvoiceVoidReserveCommand(invoiceId, landlord, cancellationId),
    );

  beforeEach(() => {
    lock = InvoiceCollectionLock.open(invoiceId, landlordId);
    collected = 0;
    invoiceLocks = {
      getOrCreateForUpdate: jest.fn(async () => lock),
      save: jest.fn(async () => undefined),
    } as unknown as jest.Mocked<InvoiceCollectionLockRepository>;
    const ledger = {
      sumEffectiveByInvoice: jest.fn(async () => collected),
    } as unknown as LedgerEntryRepository;
    const unitOfWork = {
      run: (work) => work({} as never),
    } as IUnitOfWork;
    handler = new InvoiceVoidReserveCommandHandler(
      invoiceLocks,
      ledger,
      unitOfWork,
    );
  });

  it('holds an invoice with nothing collected', async () => {
    expect(await reserve()).toEqual({
      reservationId: lock.id,
      status: VoidReservationStatus.RESERVED,
    });
    expect(lock.state).toBe(InvoiceCollectionState.VOID_PENDING);
    expect(invoiceLocks.save).toHaveBeenCalledWith(lock, expect.anything());
  });

  it('holds an invoice whose receipts were adjusted back to zero', async () => {
    collected = 0; // allocation 500k + adjustment -500k
    await reserve();
    expect(lock.state).toBe(InvoiceCollectionState.VOID_PENDING);
  });

  it('refuses when money was collected', async () => {
    collected = 1;
    await expect(reserve()).rejects.toThrow(InvoiceHasReceiptsException);
    expect(lock.state).toBe(InvoiceCollectionState.OPEN);
    expect(invoiceLocks.save).not.toHaveBeenCalled();
  });

  it('replays the same cancellation and refuses another one', async () => {
    const cancellationId = generateUuid();
    const first = await reserve(cancellationId);
    expect(await reserve(cancellationId)).toEqual(first);
    await expect(reserve()).rejects.toThrow(InvoicePaymentClosingException);
  });

  it('hides an invoice owned by another landlord', async () => {
    await expect(reserve(generateUuid(), generateUuid())).rejects.toThrow(
      InvoiceNotFoundException,
    );
    expect(lock.state).toBe(InvoiceCollectionState.OPEN);
  });
});
