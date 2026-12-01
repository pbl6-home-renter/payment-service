import { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { RecordSepayReceiptProps } from 'modules/money-receipt/domain/entities/money-receipt.props';
import { MoneyReceiptMethod } from 'modules/money-receipt/domain/enums/money-receipt-method.enum';
import { MoneyReceiptReviewReason } from 'modules/money-receipt/domain/enums/money-receipt-review-reason.enum';
import { MoneyReceiptSource } from 'modules/money-receipt/domain/enums/money-receipt-source.enum';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import { InvalidMoneyReceiptTransitionException } from 'modules/money-receipt/domain/exceptions/invalid-money-receipt-transition.exception';
import { ReceiptAlreadyAllocatedException } from 'modules/money-receipt/domain/exceptions/receipt-already-allocated.exception';
import { IdempotencyRecord } from 'modules/money-receipt/domain/value-objects/idempotency-record.vo';
import { SepaySourceKey } from 'modules/money-receipt/domain/value-objects/sepay-source-key.vo';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

const HASH = 'a'.repeat(64);

function sepayReceipt(overrides: Partial<RecordSepayReceiptProps> = {}) {
  return MoneyReceipt.recordSepay({
    providerTransactionId: '92704',
    providerAccountId: 'acc-1',
    bankReference: 'FT2633',
    amount: VndAmount.of(1_000_000),
    occurredAt: new Date('2026-12-01T03:00:00Z'),
    paymentCode: 'rtfabcdefghjk',
    landlordId: generateUuid(),
    receivingConnectionId: generateUuid(),
    ...overrides,
  });
}

function manualReceipt() {
  return MoneyReceipt.recordManual({
    landlordId: generateUuid(),
    method: MoneyReceiptMethod.CASH,
    amount: VndAmount.of(500_000),
    occurredAt: new Date(),
    note: ' paid at the door ',
    idempotency: IdempotencyRecord.of(generateUuid(), HASH),
    createdByUserId: generateUuid(),
  });
}

describe('SepaySourceKey', () => {
  it('builds the shared webhook/API v2 key', () => {
    expect(SepaySourceKey.of(' acc-1 ', 'FT2633').value).toBe(
      'sepay:acc-1:FT2633',
    );
    expect(SepaySourceKey.tryOf('acc-1', null)).toBeNull();
    expect(() => SepaySourceKey.fromValue('other:1')).toThrow(
      ValidationException,
    );
  });
});

describe('IdempotencyRecord', () => {
  it('matches the same payload hash only', () => {
    const record = IdempotencyRecord.of(generateUuid(), HASH.toUpperCase());

    expect(record.matches(HASH)).toBe(true);
    expect(record.matches('b'.repeat(64))).toBe(false);
  });

  it('rejects a non-UUID key or a malformed hash', () => {
    expect(() => IdempotencyRecord.of('key-1', HASH)).toThrow(
      ValidationException,
    );
    expect(() => IdempotencyRecord.of(generateUuid(), 'abc')).toThrow(
      ValidationException,
    );
  });
});

describe('MoneyReceipt', () => {
  it('records a SePay receipt with a shared source key, waiting for the matcher', () => {
    const receipt = sepayReceipt();

    expect(receipt.source).toBe(MoneyReceiptSource.SEPAY);
    expect(receipt.method).toBe(MoneyReceiptMethod.SEPAY);
    expect(receipt.sourceKey?.value).toBe('sepay:acc-1:FT2633');
    expect(receipt.paymentCode).toBe('RTFABCDEFGHJK');
    expect(receipt.status).toBe(MoneyReceiptStatus.NEEDS_REVIEW);
    expect(receipt.reviewReason).toBeNull();
  });

  it('quarantines SePay money without a reliable source key', () => {
    const receipt = sepayReceipt({ bankReference: null });

    expect(receipt.sourceKey).toBeNull();
    expect(receipt.status).toBe(MoneyReceiptStatus.QUARANTINED);
    expect(receipt.reviewReason).toBe(
      MoneyReceiptReviewReason.MISSING_SOURCE_KEY,
    );
  });

  it('quarantines SePay money sent to an unknown account', () => {
    const receipt = sepayReceipt({
      landlordId: null,
      receivingConnectionId: null,
    });

    expect(receipt.status).toBe(MoneyReceiptStatus.QUARANTINED);
    expect(receipt.reviewReason).toBe(MoneyReceiptReviewReason.UNKNOWN_ACCOUNT);
    expect(() => receipt.markAllocated()).toThrow(
      InvalidMoneyReceiptTransitionException,
    );
  });

  it('rejects a missing provider transaction id', () => {
    expect(() => sepayReceipt({ providerTransactionId: ' ' })).toThrow(
      ValidationException,
    );
  });

  it('records a manual receipt with its idempotency record', () => {
    const receipt = manualReceipt();

    expect(receipt.isManual()).toBe(true);
    expect(receipt.note).toBe('paid at the door');
    expect(receipt.status).toBe(MoneyReceiptStatus.NEEDS_REVIEW);
    expect(receipt.idempotency?.matches(HASH)).toBe(true);
  });

  it('allocates only once', () => {
    const receipt = manualReceipt();

    receipt.markAllocated();

    expect(receipt.status).toBe(MoneyReceiptStatus.ALLOCATED);
    expect(() => receipt.markAllocated()).toThrow(
      ReceiptAlreadyAllocatedException,
    );
  });

  it('holds money for an invoice being cancelled, then releases it to review', () => {
    const receipt = sepayReceipt();
    const invoiceId = generateUuid();

    receipt.holdForInvoice(invoiceId);
    expect(receipt.candidateInvoiceId).toBe(invoiceId);
    expect(receipt.reviewReason).toBe(MoneyReceiptReviewReason.INVOICE_CLOSING);

    receipt.sendToReview(MoneyReceiptReviewReason.INVOICE_VOID);
    expect(receipt.candidateInvoiceId).toBeNull();
    expect(receipt.reviewReason).toBe(MoneyReceiptReviewReason.INVOICE_VOID);
    expect(receipt.status).toBe(MoneyReceiptStatus.NEEDS_REVIEW);
  });
});
