import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { InvoiceHistoryPosition } from '../../application/models/invoice-history-position.model';
import type {
  ReceiptReviewItem,
  ReceiptReviewPageQueryPort,
} from '../../application/ports/receipt-review-page-query.port';
import { receiptReviewPageSql } from './sql/receipt-review-page.sql';

@Injectable()
export class TypeOrmReceiptReviewPageQuery implements ReceiptReviewPageQueryPort {
  constructor(private readonly dataSource: DataSource) {}

  findPage(
    landlordId: Uuid,
    limit: number,
    after?: InvoiceHistoryPosition,
  ): Promise<ReceiptReviewItem[]> {
    return this.dataSource.query<ReceiptReviewItem[]>(
      receiptReviewPageSql(Boolean(after)),
      after
        ? [landlordId, limit, after.occurredAt, after.id]
        : [landlordId, limit],
    );
  }
}
