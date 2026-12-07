import { Inject } from '@nestjs/common';
import { QueryHandler, type IQueryHandler } from '@nestjs/cqrs';
import { INVOICE_COLLECTION_DI_TOKEN } from '../../../invoice-collection.di-token';
import type { ReceiptReviewPageQueryPort } from '../../ports/receipt-review-page-query.port';
import { InvoiceHistoryCursor } from '../invoice-history-get/invoice-history.cursor';
import { ReceiptReviewListQuery } from './receipt-review-list.query';
import type { ReceiptReviewListResult } from './receipt-review-list.result';

@QueryHandler(ReceiptReviewListQuery)
export class ReceiptReviewListQueryHandler implements IQueryHandler<
  ReceiptReviewListQuery,
  ReceiptReviewListResult
> {
  constructor(
    @Inject(INVOICE_COLLECTION_DI_TOKEN.RECEIPT_REVIEW_PAGE_QUERY)
    private readonly pageQuery: ReceiptReviewPageQueryPort,
  ) {}

  async execute(
    query: ReceiptReviewListQuery,
  ): Promise<ReceiptReviewListResult> {
    const { landlordId, limit, cursor } = query;
    const after =
      cursor === undefined ? undefined : InvoiceHistoryCursor.decode(cursor);
    const rows = await this.pageQuery.findPage(landlordId, limit + 1, after);
    const items = rows.slice(0, limit);
    return {
      items,
      nextCursor:
        rows.length > limit
          ? InvoiceHistoryCursor.encode(items[limit - 1])
          : null,
    };
  }
}
