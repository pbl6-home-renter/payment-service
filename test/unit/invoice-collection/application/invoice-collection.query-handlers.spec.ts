import type { InvoiceCollectionReadModel } from 'modules/invoice-collection/application/ports/invoice-collection.read-model';
import type { InvoiceHistoryRecord } from 'modules/invoice-collection/application/models/invoice-history-record.model';
import { CollectionStatus } from 'modules/invoice-collection/domain/enums/collection-status.enum';
import { InvoiceHistoryKind } from 'modules/invoice-collection/domain/enums/invoice-history-kind.enum';
import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { MoneyReceiptMethod } from 'modules/money-receipt/domain/enums/money-receipt-method.enum';
import { InvoiceHistoryCursor } from 'modules/invoice-collection/application/queries/invoice-history-get/invoice-history.cursor';
import { InvoiceHistoryGetQuery } from 'modules/invoice-collection/application/queries/invoice-history-get/invoice-history-get.query';
import { InvoiceHistoryGetQueryHandler } from 'modules/invoice-collection/application/queries/invoice-history-get/invoice-history-get.query.handler';
import { InvoiceSummaryGetQuery } from 'modules/invoice-collection/application/queries/invoice-summary-get/invoice-summary-get.query';
import { InvoiceSummaryGetQueryHandler } from 'modules/invoice-collection/application/queries/invoice-summary-get/invoice-summary-get.query.handler';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { DependencyUnavailableException } from 'modules/invoice-context/domain/exceptions/dependency-unavailable.exception';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { CursorInvalidException } from 'shared/domain/exceptions/cursor-invalid.exception';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

const invoiceId = generateUuid();
const actorId = generateUuid();

function context(totalAmount = 3_000_000): InvoiceContext {
  return {
    invoiceId,
    totalAmount,
    invoiceStatus: InvoiceStatus.ISSUED,
    landlordId: generateUuid(),
    tenantIds: [],
  };
}

function record(n: number): InvoiceHistoryRecord {
  return {
    id: generateUuid(),
    kind: InvoiceHistoryKind.RECEIPT,
    amount: '1000000',
    method: MoneyReceiptMethod.CASH,
    receiptId: null,
    reason: null,
    note: null,
    occurredAt: `2026-12-02T08:00:00.00000${n}Z`,
  };
}

describe('invoice collection query handlers', () => {
  let reader: jest.Mocked<InvoiceContextReader>;
  let readModel: jest.Mocked<InvoiceCollectionReadModel>;

  beforeEach(() => {
    reader = { get: jest.fn().mockResolvedValue(context()) };
    readModel = {
      getTotals: jest
        .fn()
        .mockResolvedValue({ collected: 1_000_000, refunded: 0 }),
      findHistory: jest.fn().mockResolvedValue([]),
    };
  });

  describe('InvoiceSummaryGetQueryHandler', () => {
    const handler = () => new InvoiceSummaryGetQueryHandler(reader, readModel);

    it('reads as the session actor and uses the Tenancy total', async () => {
      const summary = await handler().execute(
        new InvoiceSummaryGetQuery(invoiceId, actorId),
      );

      expect(reader.get).toHaveBeenCalledWith(
        invoiceId,
        actorId,
        InvoiceAction.READ,
      );
      expect(summary).toMatchObject({
        totalAmount: 3_000_000,
        remainingAmount: 2_000_000,
        collectionStatus: CollectionStatus.PARTIAL,
      });
    });

    it.each([
      ['an unauthorized or missing invoice', new InvoiceNotFoundException()],
      ['Tenancy being unavailable', new DependencyUnavailableException()],
    ])('fails without touching the ledger for %s', async (_name, error) => {
      reader.get.mockRejectedValue(error);

      await expect(
        handler().execute(new InvoiceSummaryGetQuery(invoiceId, actorId)),
      ).rejects.toBe(error);
      expect(readModel.getTotals).not.toHaveBeenCalled();
    });
  });

  describe('InvoiceHistoryGetQueryHandler', () => {
    const handler = () => new InvoiceHistoryGetQueryHandler(reader, readModel);

    it('asks for one extra row and returns a cursor at the last item', async () => {
      const rows = [record(3), record(2), record(1)];
      readModel.findHistory.mockResolvedValue(rows);

      const page = await handler().execute(
        new InvoiceHistoryGetQuery(invoiceId, actorId, 2),
      );

      expect(readModel.findHistory).toHaveBeenCalledWith(
        invoiceId,
        3,
        undefined,
      );
      expect(page.items).toEqual(rows.slice(0, 2));
      expect(InvoiceHistoryCursor.decode(page.nextCursor!)).toEqual({
        occurredAt: rows[1].occurredAt,
        id: rows[1].id,
      });
    });

    it('returns no cursor on the last page', async () => {
      readModel.findHistory.mockResolvedValue([record(1)]);

      const page = await handler().execute(
        new InvoiceHistoryGetQuery(invoiceId, actorId, 2),
      );

      expect(page.nextCursor).toBeNull();
    });

    it('passes the decoded cursor position to the read model', async () => {
      const position = {
        occurredAt: '2026-12-02T08:00:00.123456Z',
        id: generateUuid() as Uuid,
      };

      await handler().execute(
        new InvoiceHistoryGetQuery(
          invoiceId,
          actorId,
          20,
          InvoiceHistoryCursor.encode(position),
        ),
      );

      expect(readModel.findHistory).toHaveBeenCalledWith(
        invoiceId,
        21,
        position,
      );
    });

    it('authorizes before looking at the cursor', async () => {
      reader.get.mockRejectedValue(new InvoiceNotFoundException());

      await expect(
        handler().execute(
          new InvoiceHistoryGetQuery(invoiceId, actorId, 20, 'garbage'),
        ),
      ).rejects.toBeInstanceOf(InvoiceNotFoundException);
    });

    it('rejects a forged cursor', async () => {
      await expect(
        handler().execute(
          new InvoiceHistoryGetQuery(invoiceId, actorId, 20, 'garbage'),
        ),
      ).rejects.toBeInstanceOf(CursorInvalidException);
      expect(readModel.findHistory).not.toHaveBeenCalled();
    });
  });
});
