import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceHistoryPosition } from '../models/invoice-history-position.model';

export interface ReceiptReviewItem extends InvoiceHistoryPosition {
  amount: string;
  bankCode: string;
  content: string | null;
}

export interface ReceiptReviewPageQueryPort {
  findPage(
    landlordId: Uuid,
    limit: number,
    after?: InvoiceHistoryPosition,
  ): Promise<ReceiptReviewItem[]>;
}
