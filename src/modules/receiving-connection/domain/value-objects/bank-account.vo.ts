import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { BankCode } from './bank-code.vo';

const VISIBLE_DIGITS = 4;

/** Bank account a landlord receives money on. Only the owner may see the full number. */
export class BankAccount {
  private constructor(
    private readonly code: BankCode,
    readonly accountNumber: string,
    readonly accountName: string,
  ) {}

  static create(props: {
    bankCode: string;
    accountNumber: string;
    accountName: string;
  }): BankAccount {
    return new BankAccount(
      BankCode.create(props.bankCode),
      requireText('accountNumber', props.accountNumber),
      requireText('accountName', props.accountName),
    );
  }

  get bankCode(): string {
    return this.code.value;
  }

  /** Account number safe for events, logs and non-owner views, e.g. `******6789`. */
  masked(): string {
    return BankAccount.mask(this.accountNumber);
  }

  /** Masks any account number the same way as {@link masked}, e.g. for raw provider data. */
  static mask(accountNumber: string): string {
    const visible = accountNumber.slice(-VISIBLE_DIGITS);
    return (
      '*'.repeat(Math.max(accountNumber.length - VISIBLE_DIGITS, 0)) + visible
    );
  }

  equals(other: BankAccount): boolean {
    return (
      this.code.equals(other.code) && this.accountNumber === other.accountNumber
    );
  }
}

function requireText(field: string, value: string): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new ValidationException(`${field} is required`);
  }
  return trimmed;
}
