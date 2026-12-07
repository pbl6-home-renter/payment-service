import { ValidationException } from 'shared/domain/exceptions/validation.exception';

/** Positive whole-VND amount. */
export class VndAmount {
  /** Wire format of an amount: a positive integer string without leading zeros. */
  static readonly PATTERN = /^[1-9][0-9]*$/;

  private constructor(readonly value: number) {}

  static parse(value: string): VndAmount {
    if (typeof value !== 'string' || !VndAmount.PATTERN.test(value)) {
      throw new ValidationException(
        'Amount must be a positive VND integer string',
      );
    }
    return VndAmount.of(Number(value));
  }

  static of(value: number): VndAmount {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new ValidationException('Amount must be a positive VND integer');
    }
    return new VndAmount(value);
  }

  equals(other: VndAmount): boolean {
    return this.value === other.value;
  }
}
