import { randomInt } from 'node:crypto';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import {
  PAYMENT_CODE_ALPHABET,
  PAYMENT_CODE_PREFIX,
  PAYMENT_CODE_RANDOM_LENGTH,
} from '../constants/payment-code.constants';

const PAYMENT_CODE_PATTERN = new RegExp(
  `^${PAYMENT_CODE_PREFIX}[${PAYMENT_CODE_ALPHABET}]{${PAYMENT_CODE_RANDOM_LENGTH}}$`,
);

export class PaymentCode {
  private constructor(readonly value: string) {}

  static generate(): PaymentCode {
    let suffix = '';
    for (let i = 0; i < PAYMENT_CODE_RANDOM_LENGTH; i++) {
      suffix += PAYMENT_CODE_ALPHABET[randomInt(PAYMENT_CODE_ALPHABET.length)];
    }
    return new PaymentCode(PAYMENT_CODE_PREFIX + suffix);
  }

  /** Accepts a code typed by a person or extracted by SePay (case-insensitive). */
  static parse(value: string): PaymentCode {
    const normalized = value?.trim().toUpperCase() ?? '';
    if (!PAYMENT_CODE_PATTERN.test(normalized)) {
      throw new ValidationException(`Invalid payment code "${value}"`);
    }
    return new PaymentCode(normalized);
  }

  static isValid(value: string): boolean {
    return PAYMENT_CODE_PATTERN.test(value?.trim().toUpperCase() ?? '');
  }

  equals(other: PaymentCode): boolean {
    return this.value === other.value;
  }
}
