import { ValidationException } from 'shared/domain/exceptions/validation.exception';

const VISIBLE_DIGITS = 4;

/** Bank account a landlord receives money on. Only the owner may see the full number. */
export class BankAccount {
  private constructor(
    readonly bankCode: string,
    readonly accountNumber: string,
    readonly accountName: string,
  ) {}

  static create(props: {
    bankCode: string;
    accountNumber: string;
    accountName: string;
  }): BankAccount {
    return new BankAccount(
      requireText('bankCode', props.bankCode).toUpperCase(),
      requireText('accountNumber', props.accountNumber),
      requireText('accountName', props.accountName),
    );
  }

  /** Account number safe for events, logs and non-owner views, e.g. `******6789`. */
  masked(): string {
    const visible = this.accountNumber.slice(-VISIBLE_DIGITS);
    return (
      '*'.repeat(Math.max(this.accountNumber.length - VISIBLE_DIGITS, 0)) +
      visible
    );
  }

  equals(other: BankAccount): boolean {
    return (
      this.bankCode === other.bankCode &&
      this.accountNumber === other.accountNumber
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
