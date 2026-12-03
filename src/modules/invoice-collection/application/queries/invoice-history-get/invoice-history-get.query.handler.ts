import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import { INVOICE_COLLECTION_DI_TOKEN } from '../../../invoice-collection.di-token';
import type { InvoiceCollectionReadModel } from '../../ports/invoice-collection.read-model';
import { InvoiceHistoryCursor } from './invoice-history.cursor';
import { InvoiceHistoryGetQuery } from './invoice-history-get.query';
import { InvoiceHistoryGetResult } from './invoice-history-get.result';

@QueryHandler(InvoiceHistoryGetQuery)
export class InvoiceHistoryGetQueryHandler implements IQueryHandler<
  InvoiceHistoryGetQuery,
  InvoiceHistoryGetResult
> {
  constructor(
    @Inject(INVOICE_CONTEXT_DI_TOKEN.READER)
    private readonly invoiceContext: InvoiceContextReader,
    @Inject(INVOICE_COLLECTION_DI_TOKEN.READ_MODEL)
    private readonly readModel: InvoiceCollectionReadModel,
  ) {}

  async execute(
    query: InvoiceHistoryGetQuery,
  ): Promise<InvoiceHistoryGetResult> {
    // Authorize first so outsiders get 404 whatever cursor they send.
    await this.invoiceContext.get(
      query.invoiceId,
      query.actorId,
      InvoiceAction.READ,
    );
    const after = query.cursor
      ? InvoiceHistoryCursor.decode(query.cursor)
      : undefined;

    const rows = await this.readModel.findHistory(
      query.invoiceId,
      query.limit + 1,
      after,
    );
    const items = rows.slice(0, query.limit);
    const last = items[items.length - 1];
    return {
      items,
      nextCursor:
        rows.length > query.limit && last
          ? InvoiceHistoryCursor.encode({
              occurredAt: last.occurredAt,
              id: last.id,
            })
          : null,
    };
  }
}
