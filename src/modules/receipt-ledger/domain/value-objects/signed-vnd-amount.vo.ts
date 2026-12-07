import { ValidationException } from 'shared/domain/exceptions/validation.exception';

/** Non-zero whole-VND amount with a sign: ledger entries and adjustment deltas. */
export class SignedVndAmount {
  /** Wire format: an optionally negative non-zero integer string without leading zeros. */
  static readonly PATTERN = /^-?[1-9][0-9]*$/;

  private constructor(readonly value: number) {}

  static parse(value: string): SignedVndAmount {
    if (typeof value !== 'string' || !SignedVndAmount.PATTERN.test(value)) {
      throw new ValidationException(
        'Amount must be a non-zero VND integer string',
      );
    }
    return SignedVndAmount.of(Number(value));
  }

  static of(value: number): SignedVndAmount {
    if (!Number.isSafeInteger(value) || value === 0) {
      throw new ValidationException('Amount must be a non-zero VND integer');
    }
    return new SignedVndAmount(value);
  }

  isNegative(): boolean {
    return this.value < 0;
  }
}
