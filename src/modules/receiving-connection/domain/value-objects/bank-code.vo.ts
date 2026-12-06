import { ValidationException } from 'shared/domain/exceptions/validation.exception';

// SePay API v2 bank_short_name/bank_code pairs verified in the P14-04a fixtures.
const BANK_CODE_ALIASES = new Map([
  ['MBBANK', 'MB'],
  ['VIETCOMBANK', 'VCB'],
]);

export class BankCode {
  private constructor(readonly value: string) {}

  static create(value: string): BankCode {
    const bankCode = BankCode.tryCreate(value);
    if (!bankCode) {
      throw new ValidationException('bankCode is required');
    }
    return bankCode;
  }

  static tryCreate(value: string): BankCode | null {
    const code = value?.trim().toUpperCase();
    return code ? new BankCode(BANK_CODE_ALIASES.get(code) ?? code) : null;
  }

  equals(other: BankCode): boolean {
    return this.value === other.value;
  }

  /** Older connections may have been saved with the bank short name. */
  equivalentValues(): string[] {
    const values = [this.value];
    for (const [alias, code] of BANK_CODE_ALIASES) {
      if (code === this.value) values.push(alias);
    }
    return values;
  }
}
