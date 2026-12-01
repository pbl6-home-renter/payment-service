import { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { AllocationSource } from 'modules/receipt-ledger/domain/enums/allocation-source.enum';
import { LedgerEntryKind } from 'modules/receipt-ledger/domain/enums/ledger-entry-kind.enum';
import { AdjustmentExceedsEffectiveAmountException } from 'modules/receipt-ledger/domain/exceptions/adjustment-exceeds-effective-amount.exception';
import { AdjustmentNotAllowedException } from 'modules/receipt-ledger/domain/exceptions/adjustment-not-allowed.exception';
import { IdempotencyRecord } from 'modules/receipt-ledger/domain/value-objects/idempotency-record.vo';
import { SignedVndAmount } from 'modules/receipt-ledger/domain/value-objects/signed-vnd-amount.vo';
import { VndAmount } from 'modules/receipt-ledger/domain/value-objects/vnd-amount.vo';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

const actorId = generateUuid();

function allocation(source: AllocationSource, amount = 1_000_000) {
  return LedgerEntry.allocate({
    receiptId: generateUuid(),
    invoiceId: generateUuid(),
    landlordId: generateUuid(),
    amount: VndAmount.of(amount),
    source,
    occurredAt: new Date('2026-12-01T03:00:00Z'),
    actorId: source === AllocationSource.AUTO ? null : actorId,
    reason:
      source === AllocationSource.REVIEW ? 'Tenant typed a wrong code' : null,
  });
}

function adjustment(delta: number) {
  return {
    delta: SignedVndAmount.of(delta),
    reason: 'Counted wrong',
    actorId,
    idempotency: IdempotencyRecord.of(generateUuid(), 'c'.repeat(64)),
  };
}

describe('SignedVndAmount', () => {
  it.each([0, 1.5])('rejects %p', (value) => {
    expect(() => SignedVndAmount.of(value)).toThrow(ValidationException);
  });

  it('keeps the sign', () => {
    expect(SignedVndAmount.of(-100_000).isNegative()).toBe(true);
  });
});

describe('LedgerEntry', () => {
  it('allocates the full receipt amount to one invoice', () => {
    const entry = allocation(AllocationSource.AUTO);

    expect(entry.kind).toBe(LedgerEntryKind.ALLOCATION);
    expect(entry.amount.value).toBe(1_000_000);
    expect(entry.actorId).toBeNull();
  });

  it('requires a reason for review allocations and an actor for manual ones', () => {
    const base = {
      receiptId: generateUuid(),
      invoiceId: generateUuid(),
      landlordId: generateUuid(),
      amount: VndAmount.of(100_000),
      occurredAt: new Date(),
    };

    expect(() =>
      LedgerEntry.allocate({
        ...base,
        source: AllocationSource.REVIEW,
        actorId,
      }),
    ).toThrow(ValidationException);
    expect(() =>
      LedgerEntry.allocate({
        ...base,
        source: AllocationSource.MANUAL_RECEIPT,
      }),
    ).toThrow(ValidationException);
  });

  it('adjusts a manual receipt with a signed delta', () => {
    const allocated = allocation(AllocationSource.MANUAL_RECEIPT);

    const entry = LedgerEntry.adjust(
      allocated,
      1_000_000,
      adjustment(-200_000),
    );

    expect(entry.kind).toBe(LedgerEntryKind.ADJUSTMENT);
    expect(entry.amount.value).toBe(-200_000);
    expect(entry.receiptId).toBe(allocated.receiptId);
    expect(entry.invoiceId).toBe(allocated.invoiceId);
  });

  it('refuses an adjustment that makes the receipt negative', () => {
    const allocated = allocation(AllocationSource.MANUAL_RECEIPT);

    expect(() =>
      LedgerEntry.adjust(allocated, 300_000, adjustment(-300_001)),
    ).toThrow(AdjustmentExceedsEffectiveAmountException);
    expect(
      LedgerEntry.adjust(allocated, 300_000, adjustment(-300_000)).amount.value,
    ).toBe(-300_000);
  });

  it('refuses adjusting SePay money', () => {
    expect(() =>
      LedgerEntry.adjust(
        allocation(AllocationSource.AUTO),
        1_000_000,
        adjustment(-1),
      ),
    ).toThrow(AdjustmentNotAllowedException);
  });
});
