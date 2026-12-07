export interface SepayTransactionResponse {
  id?: unknown;
  transfer_type?: unknown;
  bank_account_id?: unknown;
  account_number?: unknown;
  bank_brand_name?: unknown;
  amount_in?: unknown;
  transaction_date?: unknown;
  reference_number?: unknown;
  transaction_content?: unknown;
  code?: unknown;
}

export interface SepayTransactionListResponse {
  status?: string;
  data?: SepayTransactionResponse[];
  meta?: {
    pagination?: {
      current_page: number;
      last_page: number;
      total: number;
      has_more: boolean;
    };
  };
}
