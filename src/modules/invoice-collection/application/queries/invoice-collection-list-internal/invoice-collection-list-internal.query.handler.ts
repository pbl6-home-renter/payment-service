import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import {
  INVOICE_COLLECTION_BATCH_READ,
  InvoiceCollectionBatchReadPort,
  InvoiceCollectionBatchItem,
} from '../../ports/invoice-collection-batch-read.port';
import { InvoiceCollectionListInternalQuery } from './invoice-collection-list-internal.query';

@QueryHandler(InvoiceCollectionListInternalQuery)
export class InvoiceCollectionListInternalQueryHandler implements IQueryHandler<
  InvoiceCollectionListInternalQuery,
  InvoiceCollectionBatchItem[]
> {
  constructor(
    @Inject(INVOICE_COLLECTION_BATCH_READ)
    private readonly totals: InvoiceCollectionBatchReadPort,
  ) {}

  execute(
    query: InvoiceCollectionListInternalQuery,
  ): Promise<InvoiceCollectionBatchItem[]> {
    return query.faceValues
      ? this.totals.getBatchTotals(query.invoiceIds, query.faceValues)
      : this.totals.getBatchTotals(query.invoiceIds);
  }
}
