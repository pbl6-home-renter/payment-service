import { Inject } from '@nestjs/common';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import { InvoiceCollectionSummary } from '../../../domain/models/invoice-collection-summary.model';
import { InvoiceCollectionCalculator } from '../../../domain/services/invoice-collection.calculator';
import { INVOICE_COLLECTION_DI_TOKEN } from '../../../invoice-collection.di-token';
import type { InvoiceCollectionReadModel } from '../../ports/invoice-collection.read-model';
import { InvoiceSummaryGetQuery } from './invoice-summary-get.query';

/**
 * Tenancy authorizes the actor and supplies the total; Payment derives the rest from
 * its own ledger. Computed the same way for every invoice status (P14-D113).
 */
@QueryHandler(InvoiceSummaryGetQuery)
export class InvoiceSummaryGetQueryHandler implements IQueryHandler<
  InvoiceSummaryGetQuery,
  InvoiceCollectionSummary
> {
  constructor(
    @Inject(INVOICE_CONTEXT_DI_TOKEN.READER)
    private readonly invoiceContext: InvoiceContextReader,
    @Inject(INVOICE_COLLECTION_DI_TOKEN.READ_MODEL)
    private readonly readModel: InvoiceCollectionReadModel,
  ) {}

  async execute(
    query: InvoiceSummaryGetQuery,
  ): Promise<InvoiceCollectionSummary> {
    const invoice = await this.invoiceContext.get(
      query.invoiceId,
      query.actorId,
      InvoiceAction.READ,
    );
    const { collected, refunded } = await this.readModel.getTotals(
      query.invoiceId,
    );
    return InvoiceCollectionCalculator.calculate(
      invoice.totalAmount,
      collected,
      refunded,
    );
  }
}
