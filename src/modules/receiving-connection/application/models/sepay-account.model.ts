/** A bank account in the SePay company workspace, normalized for Payment use cases. */
export interface SepayAccount {
  /** SePay bank account UUID (`id`); stored as `providerAccountId`. */
  providerAccountId: string;
  /** Upper-case short code, e.g. `ACB`, `MB`. */
  bankCode: string;
  /** Upper-case SePay short name; may differ from `bankCode` for some banks. */
  bankShortName: string;
  /** NAPAS BIN, e.g. `970416`; `null` when SePay omits it. */
  bankBin: string | null;
  /** Digits only. Never log in full. */
  accountNumber: string;
  accountName: string;
  /**
   * Bank connection (API/SMS) is on. SePay notes static-QR-only accounts stay `false`
   * yet still receive money, so this alone does not reject an account.
   */
  active: boolean;
  /** Receives money only through virtual accounts; Payment's static QR cannot use it. */
  vaOnly: boolean;
}
