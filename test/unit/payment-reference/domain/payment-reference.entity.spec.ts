import { PaymentQrIssuance } from 'modules/payment-reference/domain/entities/payment-qr-issuance.entity';
import { PaymentReference } from 'modules/payment-reference/domain/entities/payment-reference.entity';
import { PaymentCode } from 'modules/payment-reference/domain/value-objects/payment-code.vo';
import { VndAmount } from 'modules/payment-reference/domain/value-objects/vnd-amount.vo';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

describe('PaymentCode', () => {
  it('generates prefixed codes without look-alike characters', () => {
    for (let i = 0; i < 50; i++) {
      const code = PaymentCode.generate();
      expect(code.value).toMatch(/^RTF[A-HJ-NP-Z2-9]{10}$/);
    }
  });

  it('parses codes case-insensitively and rejects malformed ones', () => {
    const code = PaymentCode.generate();

    expect(
      PaymentCode.parse(` ${code.value.toLowerCase()} `).equals(code),
    ).toBe(true);
    expect(() => PaymentCode.parse('RTF123')).toThrow(ValidationException);
    expect(PaymentCode.isValid('XYZABCDEFGHJK')).toBe(false);
  });
});

describe('PaymentReference', () => {
  it('creates a reference with a generated code for the invoice', () => {
    const invoiceId = generateUuid();
    const reference = PaymentReference.create({
      invoiceId,
      landlordId: generateUuid(),
    });

    expect(reference.invoiceId).toBe(invoiceId);
    expect(PaymentCode.isValid(reference.code.value)).toBe(true);
  });
});

describe('VndAmount', () => {
  it('accepts a positive VND integer', () => {
    expect(VndAmount.of(2_000_000).value).toBe(2_000_000);
  });

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects %p', (value) => {
    expect(() => VndAmount.of(value)).toThrow(ValidationException);
  });
});

describe('PaymentQrIssuance', () => {
  it('records the code/connection pair and QR amount', () => {
    const paymentReferenceId = generateUuid();
    const receivingConnectionId = generateUuid();

    const issuance = PaymentQrIssuance.create({
      paymentReferenceId,
      receivingConnectionId,
      amount: VndAmount.of(2_000_000),
      issuedByUserId: generateUuid(),
    });

    expect(issuance.paymentReferenceId).toBe(paymentReferenceId);
    expect(issuance.receivingConnectionId).toBe(receivingConnectionId);
    expect(issuance.amount.value).toBe(2_000_000);
  });
});
