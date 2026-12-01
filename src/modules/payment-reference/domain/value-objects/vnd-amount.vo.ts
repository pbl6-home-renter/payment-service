import { ValidationException } from 'shared/domain/exceptions/validation.exception';

/** Positive whole-VND amount. */
export class VndAmount {
  private constructor(readonly value: number) {}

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
