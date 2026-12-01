import { InvoiceRefund } from 'modules/invoice-refund/domain/entities/invoice-refund.entity';
import { RecordInvoiceRefundProps } from 'modules/invoice-refund/domain/entities/invoice-refund.props';
import { IdempotencyRecord } from 'modules/invoice-refund/domain/value-objects/idempotency-record.vo';
import { VndAmount } from 'modules/invoice-refund/domain/value-objects/vnd-amount.vo';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

function props(
  overrides: Partial<RecordInvoiceRefundProps> = {},
): RecordInvoiceRefundProps {
  return {
    invoiceId: generateUuid(),
    landlordId: generateUuid(),
    amount: VndAmount.of(100_000),
    occurredAt: new Date('2026-12-02T08:00:00Z'),
    actorId: generateUuid(),
    reason: ' Returned excess in cash ',
    idempotency: IdempotencyRecord.of(generateUuid(), 'd'.repeat(64)),
    ...overrides,
  };
}

describe('InvoiceRefund', () => {
  it('records an excess refund made outside Rentify', () => {
    const refund = InvoiceRefund.record(props());

    expect(refund.amount.value).toBe(100_000);
    expect(refund.reason).toBe('Returned excess in cash');
    expect(refund.idempotency.matches('d'.repeat(64))).toBe(true);
  });

  it('requires a reason', () => {
    expect(() => InvoiceRefund.record(props({ reason: '  ' }))).toThrow(
      ValidationException,
    );
  });

  it('rejects a non-positive amount through VndAmount', () => {
    expect(() => VndAmount.of(0)).toThrow(ValidationException);
  });
});
