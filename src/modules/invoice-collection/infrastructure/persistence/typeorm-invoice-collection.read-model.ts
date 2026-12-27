import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceCollectionTotals } from '../../application/models/invoice-collection-totals.model';
import { InvoiceHistoryPosition } from '../../application/models/invoice-history-position.model';
import { InvoiceHistoryRecord } from '../../application/models/invoice-history-record.model';
import { InvoiceCollectionReadModel } from '../../application/ports/invoice-collection.read-model';
import { InvoiceCollectionTotalsRow } from './rows/invoice-collection-totals.row';
import { InvoiceHistoryRow } from './rows/invoice-history.row';
import { INVOICE_COLLECTION_TOTALS_SQL } from './sql/invoice-collection-totals.sql';
import { invoiceHistorySql } from './sql/invoice-history.sql';
import {
  InvoiceCollectionBatchReadPort,
  InvoiceCollectionBatchItem,
} from '../../application/ports/invoice-collection-batch-read.port';
import {
  INVOICE_COLLECTION_BATCH_TOTALS_SQL,
  INVOICE_COLLECTION_BATCH_SETTLEMENT_SQL,
} from './sql/invoice-collection-batch-totals.sql';

@Injectable()
export class TypeOrmInvoiceCollectionReadModel
  implements InvoiceCollectionReadModel, InvoiceCollectionBatchReadPort
{
  constructor(private readonly dataSource: DataSource) {}

  getBatchTotals(
    invoiceIds: readonly Uuid[],
    faceValues?: readonly string[],
  ): Promise<InvoiceCollectionBatchItem[]> {
    return this.dataSource.query<InvoiceCollectionBatchItem[]>(
      faceValues
        ? INVOICE_COLLECTION_BATCH_SETTLEMENT_SQL
        : INVOICE_COLLECTION_BATCH_TOTALS_SQL,
      faceValues ? [invoiceIds, faceValues] : [invoiceIds],
    );
  }

  async getTotals(invoiceId: Uuid): Promise<InvoiceCollectionTotals> {
    const [row] = await this.dataSource.query<InvoiceCollectionTotalsRow[]>(
      INVOICE_COLLECTION_TOTALS_SQL,
      [invoiceId],
    );
    return {
      collected: Number(row?.collected ?? 0),
      refunded: Number(row?.refunded ?? 0),
    };
  }

  async findHistory(
    invoiceId: Uuid,
    limit: number,
    after?: InvoiceHistoryPosition,
  ): Promise<InvoiceHistoryRecord[]> {
    const params: unknown[] = after
      ? [invoiceId, limit, after.occurredAt, after.id]
      : [invoiceId, limit];
    const rows = await this.dataSource.query<InvoiceHistoryRow[]>(
      invoiceHistorySql(Boolean(after)),
      params,
    );
    return rows.map((row) => ({
      id: row.id as Uuid,
      kind: row.kind,
      amount: row.amount,
      method: row.method,
      receiptId: row.receipt_id as Uuid | null,
      reason: row.reason,
      note: row.note,
      occurredAt: row.occurred_at_text,
    }));
  }
}
