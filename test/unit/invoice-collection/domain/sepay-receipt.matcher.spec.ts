import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentCodeExtractionKind } from 'modules/invoice-collection/domain/enums/payment-code-extraction-kind.enum';
import type { ReceiptReferenceFacts } from 'modules/invoice-collection/domain/models/receipt-reference-facts.model';
import { SepayReceiptMatcher } from 'modules/invoice-collection/domain/services/sepay-receipt.matcher';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { MoneyReceiptReviewReason } from 'modules/money-receipt/domain/enums/money-receipt-review-reason.enum';
import { PaymentReference } from 'modules/payment-reference/domain/entities/payment-reference.entity';
import { PaymentCode } from 'modules/payment-reference/domain/value-objects/payment-code.vo';
import { ReceivingConnection } from 'modules/receiving-connection/domain/entities/receiving-connection.entity';
import { PaymentEnvironment } from 'modules/receiving-connection/domain/enums/payment-environment.enum';
import { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';

const CODE = 'RTFABCDEFGH23';
const OTHER = 'RTFZZZZZZZZ22';
const DAY_MS = 24 * 60 * 60 * 1000;

function connectionOf(landlordId: Uuid): ReceivingConnection {
  return ReceivingConnection.createVerified({
    landlordId,
    environment: PaymentEnvironment.SANDBOX,
    providerAccountId: generateUuid(),
    bankAccount: BankAccount.create({
      bankCode: 'MB',
      accountNumber: '0000006543',
      accountName: 'Fixture',
    }),
  });
}

describe('SepayReceiptMatcher.extractCode', () => {
  it.each([
    ['the SePay code', CODE, null],
    ['a lower-case SePay code', CODE.toLowerCase(), null],
    ['only the content', null, `MB 123 ${CODE.toLowerCase()} tien phong`],
    ['the same code in both', CODE, `${CODE}.CT tu 0123`],
  ])('finds one code from %s', (_case, code, content) => {
    const extraction = SepayReceiptMatcher.extractCode(code, content);
    expect(extraction.kind).toBe(PaymentCodeExtractionKind.FOUND);
    expect(extraction.code?.value).toBe(CODE);
  });

  it.each([
    ['two codes in the content', null, `${CODE} ${OTHER}`],
    ['a SePay code that differs from the content', CODE, `pay ${OTHER}`],
  ])('is ambiguous for %s', (_case, code, content) => {
    expect(SepayReceiptMatcher.extractCode(code, content)).toEqual({
      kind: PaymentCodeExtractionKind.AMBIGUOUS,
      code: null,
    });
  });

  it.each([
    ['nothing', null, null],
    ['an invalid SePay code', 'RTF123', 'tien phong'],
    ['a code glued to other text', null, `${CODE}X thanh toan`],
    ['a look-alike character', null, 'RTFABCDEFGH20'],
  ])('finds no code in %s', (_case, code, content) => {
    expect(SepayReceiptMatcher.extractCode(code, content).kind).toBe(
      PaymentCodeExtractionKind.NONE,
    );
  });
});

describe('SepayReceiptMatcher.decideReference', () => {
  const landlordId = generateUuid();
  let facts: ReceiptReferenceFacts;

  beforeEach(() => {
    facts = {
      extraction: {
        kind: PaymentCodeExtractionKind.FOUND,
        code: PaymentCode.parse(CODE),
      },
      reference: PaymentReference.create({
        invoiceId: generateUuid(),
        landlordId,
      }),
      connection: connectionOf(landlordId),
      receiptLandlordId: landlordId,
      issuedToConnection: true,
      now: new Date(),
    };
  });

  it('accepts the code on a QR issued to the receiving account', () => {
    expect(SepayReceiptMatcher.decideReference(facts)).toBeNull();
  });

  it('accepts a replaced account still inside its monitoring window', () => {
    facts.connection!.markReplaced(new Date(Date.now() - DAY_MS));
    expect(SepayReceiptMatcher.decideReference(facts)).toBeNull();
  });

  it('compares landlord IDs case-insensitively', () => {
    facts.receiptLandlordId = landlordId.toUpperCase() as Uuid;
    expect(SepayReceiptMatcher.decideReference(facts)).toBeNull();
  });

  it.each([
    [
      'no code',
      (f: ReceiptReferenceFacts) => {
        f.extraction = { kind: PaymentCodeExtractionKind.NONE, code: null };
        f.reference = null;
      },
      MoneyReceiptReviewReason.UNKNOWN_CODE,
    ],
    [
      'an unknown code',
      (f: ReceiptReferenceFacts) => {
        f.reference = null;
      },
      MoneyReceiptReviewReason.UNKNOWN_CODE,
    ],
    [
      'two codes',
      (f: ReceiptReferenceFacts) => {
        f.extraction = {
          kind: PaymentCodeExtractionKind.AMBIGUOUS,
          code: null,
        };
        f.reference = null;
      },
      MoneyReceiptReviewReason.AMBIGUOUS,
    ],
    [
      'a code never shown with this account',
      (f: ReceiptReferenceFacts) => {
        f.issuedToConnection = false;
      },
      MoneyReceiptReviewReason.UNKNOWN_ACCOUNT,
    ],
    [
      "another landlord's code",
      (f: ReceiptReferenceFacts) => {
        f.reference = PaymentReference.create({
          invoiceId: generateUuid(),
          landlordId: generateUuid(),
        });
      },
      MoneyReceiptReviewReason.UNKNOWN_ACCOUNT,
    ],
    [
      'a receipt owned by another landlord',
      (f: ReceiptReferenceFacts) => {
        f.receiptLandlordId = generateUuid();
      },
      MoneyReceiptReviewReason.UNKNOWN_ACCOUNT,
    ],
    [
      'a missing connection',
      (f: ReceiptReferenceFacts) => {
        f.connection = null;
      },
      MoneyReceiptReviewReason.UNKNOWN_ACCOUNT,
    ],
    [
      'an expired monitoring window',
      (f: ReceiptReferenceFacts) => {
        f.connection!.markReplaced(new Date(Date.now() - 31 * DAY_MS));
      },
      MoneyReceiptReviewReason.UNKNOWN_ACCOUNT,
    ],
  ])('sends %s to review', (_case, change, reason) => {
    change(facts);
    expect(SepayReceiptMatcher.decideReference(facts)).toBe(reason);
  });
});

describe('SepayReceiptMatcher.decideInvoice', () => {
  const landlordId = generateUuid();

  it('accepts an issued invoice of the same landlord', () => {
    expect(
      SepayReceiptMatcher.decideInvoice(
        { invoiceStatus: InvoiceStatus.ISSUED, landlordId },
        landlordId,
      ),
    ).toBeNull();
  });

  it.each([
    [
      'a void invoice',
      { invoiceStatus: InvoiceStatus.VOID, landlordId },
      MoneyReceiptReviewReason.INVOICE_VOID,
    ],
    [
      'a pending invoice',
      { invoiceStatus: InvoiceStatus.PENDING, landlordId },
      MoneyReceiptReviewReason.AMBIGUOUS,
    ],
    [
      'a legacy paid invoice',
      { invoiceStatus: InvoiceStatus.PAID, landlordId },
      MoneyReceiptReviewReason.AMBIGUOUS,
    ],
    [
      "another landlord's invoice",
      { invoiceStatus: InvoiceStatus.ISSUED, landlordId: generateUuid() },
      MoneyReceiptReviewReason.AMBIGUOUS,
    ],
    [
      'an invoice Tenancy does not show',
      null,
      MoneyReceiptReviewReason.AMBIGUOUS,
    ],
  ])('sends %s to review', (_case, invoice, reason) => {
    expect(SepayReceiptMatcher.decideInvoice(invoice, landlordId)).toBe(reason);
  });
});
