import { InvoiceCollectionLock } from 'modules/receipt-ledger/domain/entities/invoice-collection-lock.entity';
import { InvoiceCollectionState } from 'modules/receipt-ledger/domain/enums/invoice-collection-state.enum';
import { InvoiceHasReceiptsException } from 'modules/receipt-ledger/domain/exceptions/invoice-has-receipts.exception';
import { InvoiceNotIssuedException } from 'modules/receipt-ledger/domain/exceptions/invoice-not-issued.exception';
import { InvoicePaymentClosingException } from 'modules/receipt-ledger/domain/exceptions/invoice-payment-closing.exception';
import { CancellationNotReservedException } from 'modules/receipt-ledger/domain/exceptions/cancellation-not-reserved.exception';
import { VoidOutcomeConflictException } from 'modules/receipt-ledger/domain/exceptions/void-outcome-conflict.exception';
import { VoidReservationReusedException } from 'modules/receipt-ledger/domain/exceptions/void-reservation-reused.exception';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

function openLock() {
  return InvoiceCollectionLock.open(generateUuid(), generateUuid());
}

describe('InvoiceCollectionLock', () => {
  it('starts open and allows allocation', () => {
    const lock = openLock();

    expect(lock.state).toBe(InvoiceCollectionState.OPEN);
    expect(lock.canAllocate()).toBe(true);
  });

  it('refuses to reserve a cancellation once money was collected', () => {
    expect(() => openLock().reserveVoid(generateUuid(), 1)).toThrow(
      InvoiceHasReceiptsException,
    );
  });

  it('blocks allocation while a cancellation is pending; same reservation is a no-op', () => {
    const lock = openLock();
    const cancellationId = generateUuid();

    lock.reserveVoid(cancellationId, 0);
    lock.reserveVoid(cancellationId, 0);

    expect(lock.state).toBe(InvoiceCollectionState.VOID_PENDING);
    expect(lock.canAllocate()).toBe(false);
    expect(() => lock.assertCanAllocate()).toThrow(
      InvoicePaymentClosingException,
    );
    expect(() => lock.reserveVoid(generateUuid(), 0)).toThrow(
      InvoicePaymentClosingException,
    );
  });

  it('voids on success, idempotently', () => {
    const lock = openLock();
    const cancellationId = generateUuid();
    lock.reserveVoid(cancellationId, 0);

    expect(lock.completeVoid(cancellationId, true)).toBe(true);
    expect(lock.completeVoid(cancellationId, true)).toBe(false);

    expect(lock.state).toBe(InvoiceCollectionState.VOIDED);
    expect(() => lock.assertCanAllocate()).toThrow(InvoiceNotIssuedException);
    expect(() => lock.completeVoid(cancellationId, false)).toThrow(
      VoidOutcomeConflictException,
    );
    lock.reserveVoid(cancellationId, 0);
    expect(() => lock.reserveVoid(generateUuid(), 0)).toThrow(
      InvoiceNotIssuedException,
    );
  });

  it('reopens on failure so held money can be allocated again', () => {
    const lock = openLock();
    const cancellationId = generateUuid();
    lock.reserveVoid(cancellationId, 0);

    expect(lock.completeVoid(cancellationId, false)).toBe(true);
    expect(lock.completeVoid(cancellationId, false)).toBe(false);

    expect(lock.state).toBe(InvoiceCollectionState.OPEN);
    expect(lock.canAllocate()).toBe(true);
    expect(() => lock.completeVoid(cancellationId, true)).toThrow(
      VoidOutcomeConflictException,
    );
  });

  it('refuses to reserve again with a released cancellation, but accepts a new one', () => {
    const lock = openLock();
    const cancellationId = generateUuid();
    lock.reserveVoid(cancellationId, 0);
    lock.completeVoid(cancellationId, false);

    expect(() => lock.reserveVoid(cancellationId, 0)).toThrow(
      VoidReservationReusedException,
    );
    const next = generateUuid();
    lock.reserveVoid(next, 0);
    expect(lock.cancellationId).toBe(next);
    expect(lock.state).toBe(InvoiceCollectionState.VOID_PENDING);
  });

  it('rejects completion from another cancellation', () => {
    const lock = openLock();
    lock.reserveVoid(generateUuid(), 0);

    expect(() => lock.completeVoid(generateUuid(), true)).toThrow(
      CancellationNotReservedException,
    );
    expect(() => openLock().completeVoid(generateUuid(), false)).toThrow(
      CancellationNotReservedException,
    );
  });
});
