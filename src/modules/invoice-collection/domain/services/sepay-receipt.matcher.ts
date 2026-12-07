import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { MoneyReceiptReviewReason } from 'modules/money-receipt/domain/enums/money-receipt-review-reason.enum';
import {
  PAYMENT_CODE_ALPHABET,
  PAYMENT_CODE_PREFIX,
  PAYMENT_CODE_RANDOM_LENGTH,
} from 'modules/payment-reference/domain/constants/payment-code.constants';
import { PaymentCode } from 'modules/payment-reference/domain/value-objects/payment-code.vo';
import { PaymentCodeExtractionKind } from '../enums/payment-code-extraction-kind.enum';
import type { PaymentCodeExtraction } from '../models/payment-code-extraction.model';
import type { ReceiptInvoiceFacts } from '../models/receipt-invoice-facts.model';
import type { ReceiptReferenceFacts } from '../models/receipt-reference-facts.model';

/** A whole code: not glued to other letters or digits, so it is never a guess. */
const CODE_IN_TEXT = new RegExp(
  `(?<![A-Z0-9])${PAYMENT_CODE_PREFIX}[${PAYMENT_CODE_ALPHABET}]{${PAYMENT_CODE_RANDOM_LENGTH}}(?![A-Z0-9])`,
  'g',
);

/**
 * Pure P14-06c rules: money counts toward an invoice only when its payment code and
 * the receiving account both match a code–account pair Payment printed on a QR.
 * Amount, bank time and sender name are never used to guess (P14-D111).
 */
export class SepayReceiptMatcher {
  private constructor() {}

  static extractCode(
    paymentCode: string | null,
    content: string | null,
  ): PaymentCodeExtraction {
    const codes = new Set<string>();
    if (paymentCode && PaymentCode.isValid(paymentCode)) {
      codes.add(PaymentCode.parse(paymentCode).value);
    }
    for (const match of (content ?? '').toUpperCase().matchAll(CODE_IN_TEXT)) {
      codes.add(match[0]);
    }

    if (codes.size === 0) {
      return { kind: PaymentCodeExtractionKind.NONE, code: null };
    }
    if (codes.size > 1) {
      return { kind: PaymentCodeExtractionKind.AMBIGUOUS, code: null };
    }
    const [code] = codes;
    return {
      kind: PaymentCodeExtractionKind.FOUND,
      code: PaymentCode.parse(code),
    };
  }

  /** Returns why the receipt goes to review, or null when Tenancy should be asked next. */
  static decideReference(
    facts: ReceiptReferenceFacts,
  ): MoneyReceiptReviewReason | null {
    const { extraction, reference, connection } = facts;
    if (extraction.kind === PaymentCodeExtractionKind.AMBIGUOUS) {
      return MoneyReceiptReviewReason.AMBIGUOUS;
    }
    if (!reference) {
      return MoneyReceiptReviewReason.UNKNOWN_CODE;
    }
    if (
      !connection ||
      !connection.canMatch(facts.now) ||
      !sameId(connection.landlordId, facts.receiptLandlordId) ||
      !sameId(connection.landlordId, reference.landlordId) ||
      !facts.issuedToConnection
    ) {
      return MoneyReceiptReviewReason.UNKNOWN_ACCOUNT;
    }
    return null;
  }

  /**
   * `invoice` is null when Tenancy does not show it to the reference's landlord:
   * ownership is unclear, so a person decides.
   */
  static decideInvoice(
    invoice: ReceiptInvoiceFacts | null,
    expectedLandlordId: Uuid,
  ): MoneyReceiptReviewReason | null {
    if (invoice?.invoiceStatus === InvoiceStatus.VOID) {
      return MoneyReceiptReviewReason.INVOICE_VOID;
    }
    if (
      !invoice ||
      invoice.invoiceStatus !== InvoiceStatus.ISSUED ||
      !sameId(invoice.landlordId, expectedLandlordId)
    ) {
      return MoneyReceiptReviewReason.AMBIGUOUS;
    }
    return null;
  }
}

function sameId(a: Uuid | null, b: Uuid | null): boolean {
  return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
}
