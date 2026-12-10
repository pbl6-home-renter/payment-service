import { InternalServerErrorException, Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ReceiptAllocationOutcome } from 'modules/invoice-collection/domain/enums/receipt-allocation-outcome.enum';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import { SepayWebhookIngestOutcome } from 'modules/sepay-webhook/application/enums/sepay-webhook-ingest-outcome.enum';
import type {
  SepayWebhookIncomingTransfer,
  SepayWebhookIngestPort,
} from 'modules/sepay-webhook/application/ports/sepay-webhook-ingest.port';
import { SepayWebhookReceiveService } from 'modules/sepay-webhook/presentation/http/services/sepay-webhook-receive.service';

const transfer: SepayWebhookIncomingTransfer = {
  id: 987654,
  gateway: 'MBBank',
  accountNumber: '0123456789',
  transferType: 'in',
  transferAmount: 1_500_000,
  code: 'RTF123',
  referenceCode: 'FT26344ABC',
  content: 'RTF123 tien phong thang 12',
};
const receiptId = '0b9f3a2e-8f55-4a7c-9a91-3c6c2f1d4e5a' as Uuid;

function service(ingest: SepayWebhookIngestPort['ingest']) {
  return new SepayWebhookReceiveService({ ingest });
}

function logged(spy: jest.SpyInstance): string {
  return spy.mock.calls.map(([line]) => String(line)).join('\n');
}

describe('SepayWebhookReceiveService logging', () => {
  let log: jest.SpyInstance;
  let error: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  it('links the webhook to its receipt and allocation without payment data', async () => {
    await service(async () => ({
      outcome: SepayWebhookIngestOutcome.STORED,
      receiptId,
      receiptStatus: MoneyReceiptStatus.NEEDS_REVIEW,
      allocation: ReceiptAllocationOutcome.ALLOCATED,
    })).receive(transfer);

    const line = logged(log);
    expect(line).toMatch(
      new RegExp(
        `^event=sepay\\.webhook\\.received outcome=stored txn=[0-9a-f]{12} receipt=${receiptId} status=needs_review allocation=allocated$`,
      ),
    );
    for (const secret of [
      '0123456789',
      '987654',
      '1500000',
      'RTF123',
      'FT26344ABC',
    ]) {
      expect(line).not.toContain(secret);
    }
  });

  it('logs a database failure as db_error and still returns a sanitized 500', async () => {
    const failure = new QueryFailedError(
      'INSERT INTO money_receipts ...',
      ['0123456789', 'RTF123 tien phong'],
      new Error('duplicate key value violates unique constraint'),
    );
    await expect(
      service(async () => {
        throw failure;
      }).receive(transfer),
    ).rejects.toBeInstanceOf(InternalServerErrorException);

    const line = logged(error);
    expect(line).toMatch(
      /^event=sepay\.webhook\.failed kind=db_error txn=[0-9a-f]{12}$/,
    );
    expect(line).not.toContain('0123456789');
    expect(line).not.toContain('RTF123');
  });
});
