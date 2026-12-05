import { SepayBankAccountResponse } from './sepay-bank-account.response';
import { SepayPaginationResponse } from './sepay-pagination.response';

export interface SepayBankAccountListResponse {
  status?: string;
  data?: SepayBankAccountResponse[];
  meta?: { pagination?: SepayPaginationResponse };
}
