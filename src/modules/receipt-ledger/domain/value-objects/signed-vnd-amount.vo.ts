import { ValidationException } from 'shared/domain/exceptions/validation.exception';

/** Non-zero whole-VND amount with a sign: ledger entries and adjustment deltas. */
export class SignedVndAmount {
  private constructor(readonly value: number) {}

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
