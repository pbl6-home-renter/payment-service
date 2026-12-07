import type { ReceiptReviewItem } from '../../ports/receipt-review-page-query.port';

export interface ReceiptReviewListResult {
  items: ReceiptReviewItem[];
  nextCursor: string | null;
}
