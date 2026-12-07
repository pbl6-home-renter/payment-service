import type { PaymentCode } from 'modules/payment-reference/domain/value-objects/payment-code.vo';
import type { PaymentCodeExtractionKind } from '../enums/payment-code-extraction-kind.enum';

export interface PaymentCodeExtraction {
  kind: PaymentCodeExtractionKind;
  /** Set only when `kind` is FOUND. */
  code: PaymentCode | null;
}
