import { SepayAccount } from '../models/sepay-account.model';

/**
 * Read-only access to the SePay bank accounts of the company workspace.
 * Every method throws `DependencyUnavailableException` when SePay cannot answer
 * (timeout, 429, 5xx, bad token or an unexpected payload); it never returns partial data.
 */
export interface SepayAccountReader {
  /**
   * Exact match on bank code (or SePay short name) and account number, both normalized.
   * Returns `null` when no account, or more than one, matches.
   */
  findByBankAccount(
    bankCode: string,
    accountNumber: string,
  ): Promise<SepayAccount | null>;

  /** Returns `null` when SePay has no such account for the company. */
  getById(providerAccountId: string): Promise<SepayAccount | null>;
}
