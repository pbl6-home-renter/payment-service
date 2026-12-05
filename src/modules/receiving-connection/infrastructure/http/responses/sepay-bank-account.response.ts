/** One item of SePay API v2 `/bank-accounts`; only the fields Payment reads. */
export interface SepayBankAccountResponse {
  id?: string;
  account_holder_name?: string;
  account_number?: string;
  bank_short_name?: string;
  bank_code?: string;
  bank_bin?: string | null;
  active?: number | boolean | string;
  va_only?: number | boolean | string;
}
