import { OutboxModule } from 'modules/outbox/outbox.module';
import { OutboxTestModule } from '../support/outbox-test.module';
import { createHmac } from 'node:crypto';
import { type INestApplication, Logger, Module } from '@nestjs/common';
import { CommandBus, CqrsModule } from '@nestjs/cqrs';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { typeOrmBaseOptions } from 'shared/infrastructure/database/typeorm-base-options';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { InvoiceSummaryGetQuery } from 'modules/invoice-collection/application/queries/invoice-summary-get/invoice-summary-get.query';
import { InvoiceSummaryGetQueryHandler } from 'modules/invoice-collection/application/queries/invoice-summary-get/invoice-summary-get.query.handler';
import { TypeOrmInvoiceCollectionReadModel } from 'modules/invoice-collection/infrastructure/persistence/typeorm-invoice-collection.read-model';
import { InvoiceCollectionModule } from 'modules/invoice-collection/invoice-collection.module';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import { MoneyReceiptReviewReason } from 'modules/money-receipt/domain/enums/money-receipt-review-reason.enum';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import type {
  MoneyReceiptInsertResult,
  MoneyReceiptRepository,
} from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { MoneyReceiptTypeormEntity } from 'modules/money-receipt/infrastructure/persistence/money-receipt.typeorm-entity';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import { LedgerEntryTypeormEntity } from 'modules/receipt-ledger/infrastructure/persistence/ledger-entry.typeorm-entity';
import { ReceivingConnection } from 'modules/receiving-connection/domain/entities/receiving-connection.entity';
import { PaymentEnvironment } from 'modules/receiving-connection/domain/enums/payment-environment.enum';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';
import { RECEIVING_CONNECTION_DI_TOKEN } from 'modules/receiving-connection/receiving-connection.di-token';
import type { SepayWebhookIngestPort } from 'modules/sepay-webhook/application/ports/sepay-webhook-ingest.port';
import { normalizeSepayWebhookTransfer } from 'modules/sepay-webhook/application/services/sepay-webhook-transfer.normalizer';
import { SepayReceiptIngestCommand } from 'modules/sepay-webhook/application/commands/sepay-receipt-ingest/sepay-receipt-ingest.command';
import { SEPAY_WEBHOOK_PATH } from 'modules/sepay-webhook/presentation/http/constants/sepay-webhook.constants';
import { sepayWebhookRawBody } from 'modules/sepay-webhook/presentation/http/middleware/sepay-webhook-raw-body.middleware';
import { SEPAY_WEBHOOK_DI_TOKEN } from 'modules/sepay-webhook/sepay-webhook.di-token';
import { SepayWebhookModule } from 'modules/sepay-webhook/sepay-webhook.module';

@Module({})
class IntegrationInfrastructureModule {}

const secret = 'p14-webhook-local-fixture';
const owner = generateUuid();
const accountNumber = '0000006543';
const path = '/api/v1/' + SEPAY_WEBHOOK_PATH;

function payment(id: number) {
  return {
    id,
    gateway: ' MBBank ',
    accountNumber: ' 000000 6543 ',
    transferType: 'in' as const,
    transferAmount: 150_000,
    transactionDate: '2026-12-06 00:35:00',
    referenceCode: ' SB-' + id + ' ',
    code: 'rtfabcdefgh23',
    content: '  RTFABCDEFGH23 payment note  ',
  };
}

// Set P14_SEPAY_WEBHOOK_TEST_DATABASE_URL and run Jest with --roots test/integration.
jest.setTimeout(20_000);

describe('P14-06b SePay webhook receipt inbox (PostgreSQL)', () => {
  let app: INestApplication;
  let database: DataSource;
  let url: string;
  let receipts: MoneyReceiptRepository;
  let connections: ReceivingConnectionRepository;
  let active: ReceivingConnection;

  beforeAll(async () => {
    const databaseUrl = process.env.P14_SEPAY_WEBHOOK_TEST_DATABASE_URL;
    if (
      !databaseUrl ||
      new URL(databaseUrl).pathname !== '/p14_sepay_webhook_test'
    ) {
      throw new Error(
        'P14_SEPAY_WEBHOOK_TEST_DATABASE_URL must point at a disposable p14_sepay_webhook_test database',
      );
    }
    const fixture = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          ...typeOrmBaseOptions,
          url: databaseUrl,
          migrationsRun: true,
        }),
        CqrsModule.forRoot(),
        SepayWebhookModule,
        // The webhook runs the P14-06c matcher; these fixtures never match an invoice.
        InvoiceCollectionModule,
        {
          module: IntegrationInfrastructureModule,
          global: true,
          providers: [
            {
              provide: ApiConfigService,
              useValue: {
                sepayWebhookSecret: secret,
                sepay: { apiBaseUrl: 'https://userapi-sandbox.sepay.vn' },
              },
            },
            { provide: UNIT_OF_WORK_DI_TOKEN, useClass: TypeOrmUnitOfWork },
          ],
          exports: [ApiConfigService, UNIT_OF_WORK_DI_TOKEN],
        },
      ],
    })
      .overrideProvider(INVOICE_CONTEXT_DI_TOKEN.READER)
      .useValue({
        get: () => Promise.reject(new InvoiceNotFoundException()),
      })
      .overrideModule(OutboxModule)
      .useModule(OutboxTestModule)
      .compile();
    app = fixture.createNestApplication({ bodyParser: false, logger: false });
    app.setGlobalPrefix('api/v1');
    app.use(path, sepayWebhookRawBody);
    app.useGlobalFilters(new LoggingExceptionFilter());
    await app.listen(0, '127.0.0.1');
    url = (await app.getUrl()) + path;
    database = app.get(DataSource);
    receipts = app.get(MONEY_RECEIPT_DI_TOKEN.REPOSITORY);
    connections = app.get(RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY);
  });

  beforeEach(async () => {
    await database.query('DELETE FROM money_receipts');
    await database.query('DELETE FROM receiving_connections');
    active = await saveConnection(accountNumber, owner);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => app?.close());

  async function saveConnection(
    number: string,
    landlordId = generateUuid(),
    replacedAt?: Date,
    bankCode = 'MB',
  ) {
    const connection = ReceivingConnection.createVerified({
      landlordId,
      environment: PaymentEnvironment.SANDBOX,
      providerAccountId: generateUuid(),
      bankAccount: BankAccount.create({
        bankCode,
        accountNumber: number,
        accountName: 'Sandbox fixture',
      }),
    });
    if (replacedAt) connection.markReplaced(replacedAt);
    await connections.save(connection);
    return connection;
  }

  async function post(payload: object, signingSecret = secret) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify(payload, null, 2);
    const signature = createHmac('sha256', signingSecret)
      .update(timestamp + '.' + body)
      .digest('hex');
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-sepay-timestamp': timestamp,
        'x-sepay-signature': 'sha256=' + signature,
      },
      body,
    });
    return { status: response.status, body: await response.json() };
  }

  const acknowledged = { status: 200, body: { success: true } };
  const count = () => database.getRepository(MoneyReceiptTypeormEntity).count();
  const findReceipt = (id: number) =>
    receipts.findByProviderTransactionId(String(id));

  it('stores a verified receipt and replays it without changing collectedAmount', async () => {
    await saveConnection(accountNumber, generateUuid(), undefined, 'VCB');
    const invoiceId = generateUuid();
    const summary = new InvoiceSummaryGetQueryHandler(
      {
        get: async () => ({
          invoiceId,
          landlordId: owner,
          totalAmount: 150_000,
          invoiceStatus: InvoiceStatus.ISSUED,
          tenantIds: [],
        }),
      },
      new TypeOrmInvoiceCollectionReadModel(database),
    );
    const query = new InvoiceSummaryGetQuery(invoiceId, owner);
    const before = await summary.execute(query);

    expect(await post(payment(101))).toEqual(acknowledged);
    const stored = await findReceipt(101);
    expect(stored).toMatchObject({
      status: MoneyReceiptStatus.NEEDS_REVIEW,
      amount: { value: 150_000 },
      bankCode: 'MB',
      occurredAt: new Date('2026-12-05T17:35:00Z'),
      landlordId: owner,
      receivingConnectionId: active.id,
      sourceKey: { value: `sepay:${active.providerAccountId}:SB-101` },
      paymentCode: 'RTFABCDEFGH23',
      candidateInvoiceId: null,
      content: null,
      rawPayload: { content: 'RTFABCDEFGH23 payment note' },
    });
    expect(await post(payment(101))).toEqual(acknowledged);
    expect((await findReceipt(101))?.id).toBe(stored?.id);
    expect(await count()).toBe(1);
    expect((await summary.execute(query)).collectedAmount).toBe(
      before.collectedAmount,
    );
    expect(await database.getRepository(LedgerEntryTypeormEntity).count()).toBe(
      0,
    );
  });

  it('keeps one receipt for concurrent deliveries with the same ID', async () => {
    let releaseInserts!: () => void;
    const bothReady = new Promise<void>((resolve) => {
      releaseInserts = resolve;
    });
    const lock = receipts.lockSepayIdentity.bind(receipts);
    let arrivals = 0;
    jest
      .spyOn(receipts, 'lockSepayIdentity')
      .mockImplementation(async (...args) => {
        if (++arrivals === 2) releaseInserts();
        await bothReady;
        return lock(...args);
      });

    const outcomes = await Promise.all([
      post(payment(102)),
      post(payment(102)),
    ]);
    expect(outcomes).toEqual([acknowledged, acknowledged]);
    expect(await count()).toBe(1);
  });

  it('matches a receiving connection saved with a legacy bank alias', async () => {
    await database.query(
      'UPDATE receiving_connections SET bank_code = $1 WHERE id = $2',
      ['MBBANK', active.id],
    );

    expect(await post({ ...payment(116), gateway: 'MB' })).toEqual(
      acknowledged,
    );
    expect(await findReceipt(116)).toMatchObject({
      bankCode: 'MB',
      receivingConnectionId: active.id,
      landlordId: owner,
      status: MoneyReceiptStatus.NEEDS_REVIEW,
    });
  });

  it('stores different IDs and bank references even with the same amount and code', async () => {
    const outcomes = await Promise.all([
      post(payment(103)),
      post(payment(104)),
    ]);
    expect(outcomes).toEqual([acknowledged, acknowledged]);
    expect(await count()).toBe(2);
    expect((await findReceipt(103))?.id).not.toBe((await findReceipt(104))?.id);
  });

  it('deduplicates a normalized import against the webhook by shared source key', async () => {
    expect(await post(payment(105))).toEqual(acknowledged);
    const stored = await findReceipt(105);
    const command = new SepayReceiptIngestCommand({
      ...normalizeSepayWebhookTransfer(payment(105)),
      providerTransactionId: generateUuid(),
    });
    const result = await app
      .get(CommandBus)
      .execute<SepayReceiptIngestCommand, MoneyReceiptInsertResult>(command);
    expect(result.inserted).toBe(false);
    expect(result.receipt.id).toBe(stored?.id);
    expect(await count()).toBe(1);
  });

  it('matches a monitored account that is still inside the D111 window', async () => {
    const monitored = await saveConnection('0000006544', owner, new Date());
    expect(
      await post({ ...payment(106), accountNumber: '0000006544' }),
    ).toEqual(acknowledged);
    expect(await findReceipt(106)).toMatchObject({
      status: MoneyReceiptStatus.NEEDS_REVIEW,
      receivingConnectionId: monitored.id,
    });
  });

  it.each(['expired', 'closed', 'unknown', 'wrong bank'])(
    'quarantines and deduplicates a transfer to an %s connection',
    async (connection) => {
      const number = '0000006545';
      if (connection === 'expired') {
        await saveConnection(number, owner, new Date(0));
      } else if (connection === 'closed') {
        const closed = await saveConnection(number, owner, new Date());
        closed.close();
        await connections.save(closed);
      } else if (connection === 'wrong bank') {
        await saveConnection(number, generateUuid(), undefined, 'VCB');
      }
      const payload = { ...payment(107), accountNumber: number };
      const outcomes = await Promise.all([post(payload), post(payload)]);
      expect(outcomes).toEqual([acknowledged, acknowledged]);
      expect(await findReceipt(107)).toMatchObject({
        status: MoneyReceiptStatus.QUARANTINED,
        reviewReason: MoneyReceiptReviewReason.UNKNOWN_ACCOUNT,
        providerTransactionId: '107',
        sourceKey: null,
        landlordId: null,
        receivingConnectionId: null,
      });
      expect(await count()).toBe(1);
    },
  );

  it('quarantines more than one eligible match without choosing a landlord', async () => {
    await saveConnection(accountNumber);
    expect(await post(payment(108))).toEqual(acknowledged);
    expect(await findReceipt(108)).toMatchObject({
      status: MoneyReceiptStatus.QUARANTINED,
      reviewReason: MoneyReceiptReviewReason.AMBIGUOUS,
      sourceKey: null,
      landlordId: null,
      receivingConnectionId: null,
    });
  });

  it.each([undefined, '  ', 'X'.repeat(255)])(
    'keeps a replayable quarantine receipt when the reference is unusable',
    async (referenceCode) => {
      const payload = { ...payment(109), referenceCode };
      expect(await post(payload)).toEqual(acknowledged);
      expect(await post(payload)).toEqual(acknowledged);
      expect(await findReceipt(109)).toMatchObject({
        reviewReason: MoneyReceiptReviewReason.MISSING_SOURCE_KEY,
        status: MoneyReceiptStatus.QUARANTINED,
        sourceKey: null,
        landlordId: null,
        receivingConnectionId: null,
      });
      expect(await count()).toBe(1);
    },
  );

  it('retains a signed transfer for review when the optional bank time is invalid', async () => {
    expect(
      await post({ ...payment(110), transactionDate: '2026-02-30 00:35:00' }),
    ).toEqual(acknowledged);
    expect(await findReceipt(110)).toMatchObject({
      status: MoneyReceiptStatus.QUARANTINED,
      reviewReason: MoneyReceiptReviewReason.AMBIGUOUS,
      landlordId: null,
      rawPayload: { transactionDate: '2026-02-30 00:35:00' },
    });
  });

  it.each([0, -1, 1.25, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid VND amount %s before calling ingest',
    async (transferAmount) => {
      const ingest = jest.spyOn(
        app.get<SepayWebhookIngestPort>(SEPAY_WEBHOOK_DI_TOKEN.INGEST),
        'ingest',
      );
      expect((await post({ ...payment(111), transferAmount })).status).toBe(
        422,
      );
      expect(ingest).not.toHaveBeenCalled();
      expect(await count()).toBe(0);
    },
  );

  it('rejects an outgoing transfer and leaves the inbox empty', async () => {
    expect((await post({ ...payment(112), transferType: 'out' })).status).toBe(
      422,
    );
    expect(await count()).toBe(0);
  });

  it('returns 401 on the wrong signature without invoking ingest', async () => {
    const ingest = jest.spyOn(
      app.get<SepayWebhookIngestPort>(SEPAY_WEBHOOK_DI_TOKEN.INGEST),
      'ingest',
    );
    expect((await post(payment(113), 'wrong-fixture-secret')).status).toBe(401);
    expect(ingest).not.toHaveBeenCalled();
    expect(await count()).toBe(0);
  });

  it('returns a sanitized 500 on a PostgreSQL write failure and accepts retry', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const error = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    await database.query(`
      ALTER TABLE money_receipts ADD CONSTRAINT test_webhook_write
      CHECK (provider_transaction_id <> '114') NOT VALID
    `);
    try {
      expect(await post(payment(114))).toEqual({
        status: 500,
        body: { statusCode: 500, code: 'INTERNAL_SERVER_ERROR' },
      });
      expect(warn).toHaveBeenCalledWith(
        '[HttpException] InternalServerErrorException (500) [INTERNAL_SERVER_ERROR]: Internal Server Error - Path: ' +
          path,
      );
      // P14-08c: the failure is classified without echoing payment data.
      const logged = error.mock.calls.map(([line]) => String(line));
      expect(logged).toContainEqual(
        expect.stringMatching(
          /^event=sepay\.webhook\.failed kind=db_error txn=[0-9a-f]{12}$/,
        ),
      );
      expect(await count()).toBe(0);
    } finally {
      error.mockRestore();
      await database.query(
        'ALTER TABLE money_receipts DROP CONSTRAINT test_webhook_write',
      );
    }
    expect(await post(payment(114))).toEqual(acknowledged);
    expect(await count()).toBe(1);
  });

  it('waits for commit and returns 500 if a deferred PostgreSQL check fails', async () => {
    await database.query(
      'CREATE TABLE test_webhook_commit (id varchar(100) PRIMARY KEY)',
    );
    try {
      await database.query(`
        ALTER TABLE money_receipts ADD CONSTRAINT test_webhook_commit
        FOREIGN KEY (provider_transaction_id) REFERENCES test_webhook_commit(id)
        DEFERRABLE INITIALLY DEFERRED
      `);
      expect(await post(payment(115))).toEqual({
        status: 500,
        body: { statusCode: 500, code: 'INTERNAL_SERVER_ERROR' },
      });
      expect(await count()).toBe(0);
      await database.query('INSERT INTO test_webhook_commit VALUES ($1)', [
        '115',
      ]);
      expect(await post(payment(115))).toEqual(acknowledged);
      expect(await count()).toBe(1);
    } finally {
      await database.query(
        'ALTER TABLE money_receipts DROP CONSTRAINT IF EXISTS test_webhook_commit',
      );
      await database.query('DROP TABLE test_webhook_commit');
    }
  });
});
