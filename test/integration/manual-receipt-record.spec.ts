import { OutboxModule } from 'modules/outbox/outbox.module';
import { OutboxTestModule } from '../support/outbox-test.module';
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { type INestApplication, Module } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CqrsModule } from '@nestjs/cqrs';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { DataSource, Raw } from 'typeorm';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { typeOrmBaseOptions } from 'shared/infrastructure/database/typeorm-base-options';
import { InternalHttpModule } from 'shared/infrastructure/http/internal-http.module';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { ResponseTransformInterceptor } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import { AppValidationPipe } from 'shared/presentation/http/pipes/app-validation.pipe';
import { SecurityModule } from 'shared/security.module';
import { InvoiceCollectionModule } from 'modules/invoice-collection/invoice-collection.module';
import { INVOICE_COLLECTION_DI_TOKEN } from 'modules/invoice-collection/invoice-collection.di-token';
import type { AdjustmentNotificationOutboxPort } from 'modules/invoice-collection/application/ports/adjustment-notification-outbox.port';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import type { InvoiceRefundRepository } from 'modules/invoice-refund/domain/repositories/invoice-refund.repository';
import { InvoiceRefund } from 'modules/invoice-refund/domain/entities/invoice-refund.entity';
import { IdempotencyRecord as RefundIdempotency } from 'modules/invoice-refund/domain/value-objects/idempotency-record.vo';
import { VndAmount as RefundVndAmount } from 'modules/invoice-refund/domain/value-objects/vnd-amount.vo';
import { INVOICE_REFUND_DI_TOKEN } from 'modules/invoice-refund/invoice-refund.di-token';
import { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { VndAmount as ReceiptVndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import { OutboxStatus } from 'modules/outbox/domain/enums/outbox-status.enum';
import { OutboxTypeormEntity } from 'modules/outbox/infrastructure/persistence/outbox.typeorm-entity';
import { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import { AllocationSource } from 'modules/receipt-ledger/domain/enums/allocation-source.enum';
import { VndAmount as LedgerVndAmount } from 'modules/receipt-ledger/domain/value-objects/vnd-amount.vo';
import { MoneyReceiptTypeormEntity } from 'modules/money-receipt/infrastructure/persistence/money-receipt.typeorm-entity';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { LedgerEntryTypeormEntity } from 'modules/receipt-ledger/infrastructure/persistence/ledger-entry.typeorm-entity';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';

@Module({})
class IntegrationInfrastructureModule {}

const owner = generateUuid();
const otherLandlord = generateUuid();
const serviceToken = 'manual-receipt-integration-test';
const cash = {
  amount: '1000000',
  method: 'cash',
  occurredAt: '2026-12-01T02:00:00.000Z',
  note: 'Received at the property',
};
const transfer = {
  amount: '2000000',
  method: 'external_transfer',
  occurredAt: '2026-12-01T10:00:00+07:00',
  note: 'Received in a separate bank account',
  acknowledgedOutsideSepay: true,
};

// P14_MANUAL_RECEIPT_TEST_DATABASE_URL=postgres://... npm test -- --runInBand --roots test/integration
jest.setTimeout(20_000);

describe('P14-07a manual receipt API (PostgreSQL)', () => {
  let app: INestApplication;
  let peer: Server;
  let database: DataSource;
  let paymentUrl: string;
  let ownerToken: string;
  let otherToken: string;
  let lockedToken: string;
  let pendingToken: string;
  let tenantToken: string;
  const invoices = new Map<
    string,
    { landlordId: Uuid; invoiceStatus: InvoiceStatus; tenantIds: string[] }
  >();
  const actions: Array<{ invoiceId: string; action: string | null }> = [];
  let tenancyUnavailable = false;

  beforeAll(async () => {
    const databaseUrl = process.env.P14_MANUAL_RECEIPT_TEST_DATABASE_URL;
    if (
      !databaseUrl ||
      new URL(databaseUrl).pathname !== '/p14_manual_receipts_test'
    ) {
      throw new Error(
        'P14_MANUAL_RECEIPT_TEST_DATABASE_URL must point at a disposable p14_manual_receipts_test database',
      );
    }

    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'manual-receipt-test' };
    const issuer = 'manual-receipt-test-identity';
    const audience = 'manual-receipt-test-payment';
    const token = (sub: Uuid, status: UserStatus, role = UserRole.LANDLORD) =>
      new SignJWT({ status, role })
        .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
        .setSubject(sub)
        .setIssuer(issuer)
        .setAudience(audience)
        .setExpirationTime('5m')
        .sign(privateKey);
    [ownerToken, otherToken, lockedToken, pendingToken, tenantToken] =
      await Promise.all([
        token(owner, UserStatus.ACTIVE),
        token(otherLandlord, UserStatus.ACTIVE),
        token(owner, UserStatus.LOCKED),
        token(owner, UserStatus.PENDING_VERIFICATION),
        token(generateUuid(), UserStatus.ACTIVE, UserRole.TENANT),
      ]);

    peer = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const invoiceId = url.pathname.replace(
        /^\/internal\/payment\/invoices\//,
        '',
      );
      const action = url.searchParams.get('action');
      const invoice = invoices.get(invoiceId);
      response.setHeader('content-type', 'application/json');
      if (url.pathname === '/jwks') {
        response.end(JSON.stringify({ keys: [jwk] }));
      } else if (request.headers['x-service-token'] !== serviceToken) {
        response.writeHead(401).end();
      } else if (tenancyUnavailable) {
        response.writeHead(503).end();
      } else if (
        !invoice ||
        invoice.landlordId !== url.searchParams.get('actorId')
      ) {
        response
          .writeHead(404)
          .end(JSON.stringify({ code: 'INVOICE_NOT_FOUND' }));
      } else {
        actions.push({ invoiceId, action });
        response.end(
          JSON.stringify({
            statusCode: 200,
            code: 'INVOICE_PAYMENT_CONTEXT_FETCHED',
            data: {
              ...invoice,
              invoiceId,
              totalAmount: '3000000',
              tenantSnapshotAvailable: true,
            },
          }),
        );
      }
    });
    await new Promise<void>((resolve, reject) => {
      peer.once('error', reject);
      peer.listen(0, '127.0.0.1', resolve);
    });
    const address = peer.address();
    if (!address || typeof address === 'string')
      throw new Error('Tenancy fixture did not bind');
    const peerUrl = 'http://127.0.0.1:' + address.port;

    const fixture = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          ...typeOrmBaseOptions,
          url: databaseUrl,
          migrationsRun: true,
        }),
        CqrsModule.forRoot(),
        SecurityModule,
        InvoiceCollectionModule,
        {
          module: IntegrationInfrastructureModule,
          global: true,
          imports: [InternalHttpModule],
          providers: [
            {
              provide: ApiConfigService,
              useValue: {
                auth: {
                  jwksUrl: peerUrl + '/jwks',
                  issuer,
                  audience,
                  serviceToken,
                },
                peerServices: { tenancyUrl: peerUrl, timeoutMs: 1000 },
                sepay: { apiBaseUrl: 'https://userapi-sandbox.sepay.vn' },
              },
            },
            { provide: UNIT_OF_WORK_DI_TOKEN, useClass: TypeOrmUnitOfWork },
          ],
          exports: [
            ApiConfigService,
            UNIT_OF_WORK_DI_TOKEN,
            InternalHttpModule,
          ],
        },
      ],
    })
      .overrideModule(OutboxModule)
      .useModule(OutboxTestModule)
      .compile();
    app = fixture.createNestApplication({ logger: false });
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new LoggingExceptionFilter());
    app.useGlobalPipes(new AppValidationPipe());
    app.useGlobalInterceptors(
      new ResponseTransformInterceptor(app.get(Reflector)),
    );
    await app.listen(0, '127.0.0.1');
    database = app.get(DataSource);
    paymentUrl = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
    if (peer?.listening) {
      await new Promise<void>((resolve, reject) =>
        peer.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  function invoice(
    invoiceStatus = InvoiceStatus.ISSUED,
    landlordId = owner,
    tenantIds: string[] = [],
  ): Uuid {
    const invoiceId = generateUuid();
    invoices.set(invoiceId, { landlordId, invoiceStatus, tenantIds });
    return invoiceId;
  }

  async function call(
    invoiceId: string,
    endpoint: string,
    options: RequestInit,
  ) {
    const url = new URL(
      endpoint,
      paymentUrl + '/api/v1/payments/invoices/' + invoiceId + '/',
    );
    const response = await fetch(url, options);
    return {
      status: response.status,
      body: (await response.json()) as Record<string, unknown>,
    };
  }

  function post(
    invoiceId: string,
    key: string | null,
    body: object = cash,
    token = ownerToken,
  ) {
    return call(invoiceId, 'manual-receipts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(key === null ? {} : { 'Idempotency-Key': key }),
      },
      body: JSON.stringify(body),
    });
  }

  function get(invoiceId: Uuid, endpoint: 'summary' | 'history') {
    return call(invoiceId, endpoint, {
      headers: { Authorization: 'Bearer ' + ownerToken },
    });
  }

  function counts() {
    return Promise.all([
      database.getRepository(MoneyReceiptTypeormEntity).count(),
      database.getRepository(LedgerEntryTypeormEntity).count(),
    ]);
  }

  function failure(status: number, code: string) {
    return { status, body: { statusCode: status, code } };
  }

  it('records 1 million cash and 2 million external transfer, then reads the paid summary and two receipts', async () => {
    const id = invoice();
    const cashResult = await post(id, generateUuid());
    const transferResult = await post(id, generateUuid(), transfer);
    const transferTime = '2026-12-01T03:00:00.000Z';
    expect(cashResult).toEqual({
      status: 201,
      body: {
        statusCode: 201,
        code: 'PAYMENT_MANUAL_RECEIPT_RECORDED',
        data: {
          id: expect.any(String),
          invoiceId: id,
          amount: cash.amount,
          method: cash.method,
          occurredAt: cash.occurredAt,
          status: 'allocated',
        },
      },
    });
    expect(transferResult).toEqual({
      status: 201,
      body: {
        statusCode: 201,
        code: 'PAYMENT_MANUAL_RECEIPT_RECORDED',
        data: {
          id: expect.any(String),
          invoiceId: id,
          amount: transfer.amount,
          method: transfer.method,
          occurredAt: transferTime,
          status: 'allocated',
        },
      },
    });
    expect(await get(id, 'summary')).toEqual({
      status: 200,
      body: {
        statusCode: 200,
        code: 'PAYMENT_SUMMARY_FETCHED',
        data: {
          totalAmount: '3000000',
          collectedAmount: '3000000',
          remainingAmount: '0',
          excessAmount: '0',
          refundedAmount: '0',
          collectionStatus: 'paid',
        },
      },
    });
    const cashId = (cashResult.body.data as { id: Uuid }).id;
    const transferId = (transferResult.body.data as { id: Uuid }).id;
    expect(await get(id, 'history')).toEqual({
      status: 200,
      body: {
        statusCode: 200,
        code: 'PAYMENT_HISTORY_FETCHED',
        data: {
          items: [
            {
              kind: 'receipt',
              id: transferId,
              amount: transfer.amount,
              method: transfer.method,
              occurredAt: transferTime,
              note: transfer.note,
            },
            {
              kind: 'receipt',
              id: cashId,
              amount: cash.amount,
              method: cash.method,
              occurredAt: cash.occurredAt,
              note: cash.note,
            },
          ],
          nextCursor: null,
        },
      },
    });
    expect(
      actions
        .filter(({ invoiceId }) => invoiceId === id)
        .map(({ action }) => action),
    ).toEqual(['write', 'write', 'read', 'read']);
    expect(invoices.get(id)?.invoiceStatus).toBe(InvoiceStatus.ISSUED);
    expect(
      await database
        .getRepository(MoneyReceiptTypeormEntity)
        .findOneBy({ id: cashId }),
    ).toMatchObject({
      source: 'manual',
      status: 'allocated',
      createdByUserId: owner,
      bankCode: null,
      receivingConnectionId: null,
      idempotencyKey: expect.any(String),
      requestHash: createHash('sha256')
        .update(
          JSON.stringify({
            invoiceId: id,
            ...cash,
            acknowledgedOutsideSepay: false,
          }),
        )
        .digest('hex'),
    });
  });

  it.each([
    '0193d469-792d-7b36-af09-1c2c77d08c4b',
    '0193d469-792d-8b36-af09-1c2c77d08c4b',
  ])(
    'returns the original result on normalized replay with key %s after invoice status changes',
    async (key) => {
      const id = invoice();
      const original = await post(id, key);
      expect(original.status).toBe(201);
      const before = await counts();
      invoices.set(id, {
        landlordId: owner,
        invoiceStatus: InvoiceStatus.VOID,
        tenantIds: [],
      });
      expect(
        await post(id.toUpperCase(), key.toUpperCase(), {
          ...cash,
          occurredAt: '2026-12-01T09:00:00+07:00',
          note: ' ' + cash.note + ' ',
        }),
      ).toEqual(original);
      expect(await counts()).toEqual(before);
    },
  );

  it('records equal amounts and timestamps under distinct keys, including excess', async () => {
    const id = invoice();
    const before = await counts();
    expect((await post(id, generateUuid(), transfer)).status).toBe(201);
    expect((await post(id, generateUuid(), transfer)).status).toBe(201);
    expect(await counts()).toEqual(before.map((count) => count + 2));
    expect(await get(id, 'summary')).toMatchObject({
      status: 200,
      body: { data: { collectedAmount: '4000000', excessAmount: '1000000' } },
    });
  });

  it('serializes concurrent requests with one key and allocates exactly once', async () => {
    const id = invoice();
    const key = generateUuid();
    const before = await counts();
    const [left, right] = await Promise.all([post(id, key), post(id, key)]);
    expect(left.status).toBe(201);
    expect(right).toEqual(left);
    expect(await counts()).toEqual(before.map((count) => count + 1));
  });

  it('rejects changed payloads, including the same key on another invoice', async () => {
    const id = invoice();
    const key = generateUuid();
    expect((await post(id, key)).status).toBe(201);
    const before = await counts();
    const conflict = failure(409, 'IDEMPOTENCY_KEY_REUSED');
    expect(await post(id, key, { ...cash, amount: '1000001' })).toEqual(
      conflict,
    );
    expect(await post(invoice(), key)).toEqual(conflict);
    expect(await counts()).toEqual(before);
    expect(
      (
        await post(
          invoice(InvoiceStatus.ISSUED, otherLandlord),
          key,
          cash,
          otherToken,
        )
      ).status,
    ).toBe(201);
  });

  it('uses the landlord/key unique index for concurrent requests on different invoices', async () => {
    const key = generateUuid();
    const before = await counts();
    const results = await Promise.all([
      post(invoice(), key),
      post(invoice(), key),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(results.find((result) => result.status === 409)).toEqual(
      failure(409, 'IDEMPOTENCY_KEY_REUSED'),
    );
    expect(await counts()).toEqual(before.map((count) => count + 1));
  });

  it('rejects unauthenticated, foreign, locked and inactive actors', async () => {
    const id = invoice();
    const before = await counts();
    expect(await post(id, generateUuid(), cash, '')).toEqual(
      failure(401, 'UNAUTHORIZED'),
    );
    expect(await post(id, generateUuid(), cash, tenantToken)).toEqual(
      failure(403, 'FORBIDDEN'),
    );
    expect(await post(id, generateUuid(), cash, otherToken)).toEqual(
      failure(404, 'INVOICE_NOT_FOUND'),
    );
    expect(await post(id, generateUuid(), cash, lockedToken)).toEqual(
      failure(403, 'ACCOUNT_LOCKED'),
    );
    expect(await post(id, generateUuid(), cash, pendingToken)).toEqual(
      failure(403, 'FORBIDDEN'),
    );
    expect(await counts()).toEqual(before);
  });

  it.each([InvoiceStatus.PENDING, InvoiceStatus.VOID, InvoiceStatus.PAID])(
    'rejects an invoice with Tenancy status %s',
    async (status) => {
      const before = await counts();
      expect(await post(invoice(status), generateUuid())).toEqual(
        failure(409, 'INVOICE_NOT_ISSUED'),
      );
      expect(await counts()).toEqual(before);
    },
  );

  it('honors a cancellation reservation in the Payment invoice lock', async () => {
    const id = invoice();
    const locks = app.get<InvoiceCollectionLockRepository>(
      RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY,
    );
    await app
      .get<TypeOrmUnitOfWork>(UNIT_OF_WORK_DI_TOKEN)
      .run(async (context) => {
        const lock = await locks.getOrCreateForUpdate(id, owner, context);
        lock.reserveVoid(generateUuid(), 0);
        await locks.save(lock, context);
      });
    const before = await counts();
    expect(await post(id, generateUuid())).toEqual(
      failure(409, 'INVOICE_PAYMENT_CLOSING'),
    );
    expect(await counts()).toEqual(before);
  });

  it('validates UUIDs, amounts, method, date-time, note, acknowledgement and unknown fields', async () => {
    const id = invoice();
    const before = await counts();
    const invalid = failure(422, 'VALIDATION_FAILED');
    const { acknowledgedOutsideSepay: _acknowledgement, ...unacknowledged } =
      transfer;
    expect(await post('invalid', generateUuid())).toEqual(invalid);
    expect(await post(id, 'invalid')).toEqual(invalid);
    expect(await post(id, null)).toEqual(invalid);
    for (const body of [
      unacknowledged,
      { ...transfer, acknowledgedOutsideSepay: false },
      { ...cash, acknowledgedOutsideSepay: null },
      { ...cash, amount: 1000000 },
      { ...cash, amount: '0' },
      { ...cash, amount: '01' },
      { ...cash, amount: '1.5' },
      { ...cash, amount: '9007199254740992' },
      { ...cash, method: 'sepay' },
      { ...cash, occurredAt: '2026-12-01' },
      { ...cash, occurredAt: '2026-12-01T02:00:00' },
      { ...cash, occurredAt: 1796090400000 },
      { ...cash, occurredAt: '2026-02-30T00:00:00Z' },
      { ...cash, note: '' },
      { ...cash, bankCode: 'unsupported' },
    ]) {
      expect(await post(id, generateUuid(), body)).toEqual(invalid);
    }
    expect(await counts()).toEqual(before);
  });

  it('accepts a 500-character note and rejects a 501-character note', async () => {
    const id = invoice();
    const key = generateUuid();
    const note = 'ả'.repeat(500);

    expect(await post(id, key, { ...cash, note: note + 'ả' })).toEqual(
      failure(422, 'VALIDATION_FAILED'),
    );
    expect((await post(id, key, { ...cash, note })).status).toBe(201);
  });

  it('leaves no records when Tenancy fails and accepts the same key after recovery', async () => {
    const id = invoice();
    const key = generateUuid();
    const before = await counts();
    tenancyUnavailable = true;
    try {
      expect(await post(id, key)).toEqual(
        failure(503, 'DEPENDENCY_UNAVAILABLE'),
      );
      expect(await counts()).toEqual(before);
    } finally {
      tenancyUnavailable = false;
    }
    expect((await post(id, key)).status).toBe(201);
  });

  it('rolls back the receipt and idempotency key if allocation persistence fails', async () => {
    const id = invoice();
    const key = generateUuid();
    const before = await counts();
    const ledger = app.get<LedgerEntryRepository>(
      RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY,
    );
    const append = jest
      .spyOn(ledger, 'append')
      .mockRejectedValueOnce(new Error('Simulated allocation write failure'));
    try {
      expect(await post(id, key)).toEqual(
        failure(500, 'INTERNAL_SERVER_ERROR'),
      );
      expect(append).toHaveBeenCalledTimes(1);
      expect(await counts()).toEqual(before);
    } finally {
      append.mockRestore();
    }
    expect((await post(id, key)).status).toBe(201);
    expect(await counts()).toEqual(before.map((count) => count + 1));
  });

  describe('Manual adjustments and notifications', () => {
    async function receiptOn(invoiceId: Uuid, body: object = cash) {
      const result = await post(invoiceId, generateUuid(), body);
      expect(result.status).toBe(201);
      return (result.body.data as { id: string }).id;
    }

    function adjust(
      receiptId: string,
      delta: string,
      key: string = generateUuid(),
      reason = 'Counted wrong',
      token = ownerToken,
    ) {
      return fetch(
        paymentUrl +
          '/api/v1/payments/manual-receipts/' +
          receiptId +
          '/adjustments',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + token,
            'Idempotency-Key': key,
          },
          body: JSON.stringify({ delta, reason }),
        },
      ).then(async (response) => ({
        status: response.status,
        body: (await response.json()) as Record<string, unknown>,
      }));
    }

    function adjustmentEvents(invoiceId: Uuid) {
      return database.getRepository(OutboxTypeormEntity).findBy({
        aggregateType: 'LedgerEntry',
        payload: Raw(
          (column) =>
            `${column} #>> '{notification,data,invoiceId}' = :invoiceId`,
          { invoiceId },
        ),
      });
    }

    it('queues one allowlisted event per signed adjustment and keeps the original receipt in history', async () => {
      const tenant = generateUuid();
      const id = invoice(InvoiceStatus.ISSUED, owner, [
        tenant,
        tenant.toUpperCase(),
        owner,
        '00000000-0000-0000-0000-000000000000',
      ]);
      const receiptId = await receiptOn(id);

      const up = await adjust(
        receiptId,
        '200000',
        generateUuid(),
        'Missed a note',
      );
      const down = await adjust(receiptId, '-1200000');
      expect(up).toEqual({
        status: 201,
        body: {
          statusCode: 201,
          code: 'PAYMENT_MANUAL_ADJUSTMENT_RECORDED',
          data: {
            id: expect.any(String),
            kind: 'adjustment',
            amount: '200000',
            receiptId,
            reason: 'Missed a note',
            occurredAt: expect.any(String),
          },
        },
      });
      expect(down.status).toBe(201);
      expect(await adjust(receiptId, '-1')).toEqual(
        failure(409, 'ADJUSTMENT_EXCEEDS_RECEIPT'),
      );

      const summary = (await get(id, 'summary')).body.data as Record<
        string,
        unknown
      >;
      expect(summary.collectedAmount).toBe('0');
      const history = (await get(id, 'history')).body.data as {
        items: Array<Record<string, unknown>>;
      };
      expect(history.items.map((item) => [item.kind, item.amount])).toEqual(
        expect.arrayContaining([
          ['receipt', cash.amount],
          ['adjustment', '200000'],
          ['adjustment', '-1200000'],
        ]),
      );
      const stored = await database
        .getRepository(LedgerEntryTypeormEntity)
        .findBy({ receiptId: receiptId as Uuid });
      expect(stored.filter((row) => row.kind === 'adjustment')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ actorId: owner, reason: 'Missed a note' }),
        ]),
      );
      const events = await adjustmentEvents(id);
      expect(events).toHaveLength(2);
      expect(new Set(events.map((event) => event.id)).size).toBe(2);
      for (const [result, delta, signedDelta] of [
        [up, '200000', '+200000'],
        [down, '-1200000', '-1200000'],
      ] as const) {
        const entry = result.body.data as { id: Uuid; occurredAt: string };
        const event = events.find((row) => row.aggregateId === entry.id);
        expect(event).toMatchObject({
          eventType: 'notification.requested',
          routingKey: 'notification.requested',
          status: OutboxStatus.PENDING,
          headers: { occurredAt: entry.occurredAt },
        });
        expect(event?.payload).toEqual({
          sourceService: 'payment-service',
          recipientUserIds: [owner, tenant],
          notification: {
            type: 'invoice',
            title: 'Payment adjusted',
            body: `A manual payment for your invoice was adjusted by ${signedDelta} VND.`,
            deepLink: `/invoices/${id}`,
            data: { messageKey: 'payment.adjusted', invoiceId: id, delta },
          },
        });
      }
    });

    it('lets only one of two racing reductions pass when both would go negative', async () => {
      const id = invoice();
      const receiptId = await receiptOn(id);
      const results = await Promise.all([
        adjust(receiptId, '-700000'),
        adjust(receiptId, '-700000'),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
      expect(await adjustmentEvents(id)).toHaveLength(1);
    });

    it('replays the same key and payload, rejects a different payload', async () => {
      const id = invoice();
      const receiptId = await receiptOn(id);
      const key = generateUuid();
      const [first, second] = await Promise.all([
        adjust(receiptId, '-100000', key),
        adjust(receiptId, '-100000', key),
      ]);
      expect(second.body.data).toEqual(first.body.data);
      expect(first.status).toBe(201);
      expect(await adjust(receiptId, '-200000', key)).toEqual(
        failure(409, 'IDEMPOTENCY_KEY_REUSED'),
      );
      const events = await adjustmentEvents(id);
      expect(events).toHaveLength(1);
      expect(events[0].payload.recipientUserIds).toEqual([owner]);
    });

    it('rolls back the adjustment and outbox row together and accepts the same key on retry', async () => {
      const id = invoice();
      const receiptId = await receiptOn(id);
      const key = generateUuid();
      const before = await counts();
      const notifications = app.get<AdjustmentNotificationOutboxPort>(
        INVOICE_COLLECTION_DI_TOKEN.PAYMENT_NOTIFICATION_OUTBOX,
      );
      const append = notifications.appendAdjusted.bind(notifications);
      const failOnce = jest
        .spyOn(notifications, 'appendAdjusted')
        .mockImplementationOnce(async (...args) => {
          await append(...args);
          throw new Error('Simulated failure after outbox insert');
        });
      try {
        expect(await adjust(receiptId, '200000', key)).toEqual(
          failure(500, 'INTERNAL_SERVER_ERROR'),
        );
        expect(failOnce).toHaveBeenCalledTimes(1);
        expect(await counts()).toEqual(before);
        expect(await adjustmentEvents(id)).toHaveLength(0);
      } finally {
        failOnce.mockRestore();
      }

      expect((await adjust(receiptId, '200000', key)).status).toBe(201);
      expect(await counts()).toEqual([before[0], before[1] + 1]);
      expect(await adjustmentEvents(id)).toHaveLength(1);
    });

    it('refuses SePay receipts, other landlords and invalid deltas', async () => {
      const id = invoice();
      const receipts = app.get<MoneyReceiptRepository>(
        MONEY_RECEIPT_DI_TOKEN.REPOSITORY,
      );
      const ledger = app.get<LedgerEntryRepository>(
        RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY,
      );
      const { receipt: sepay } = await receipts.insertOnce(
        MoneyReceipt.recordSepay({
          providerTransactionId: generateUuid(),
          amount: ReceiptVndAmount.of(1_000_000),
          occurredAt: new Date(),
          landlordId: owner,
          receivingConnectionId: generateUuid(),
        }),
      );
      await ledger.append(
        LedgerEntry.allocate({
          receiptId: sepay.id,
          invoiceId: id,
          landlordId: owner,
          amount: LedgerVndAmount.of(1_000_000),
          source: AllocationSource.AUTO,
          occurredAt: sepay.occurredAt,
        }),
      );
      expect(await adjust(sepay.id, '-1')).toEqual(
        failure(409, 'RECEIPT_NOT_MANUAL'),
      );

      const receiptId = await receiptOn(id);
      expect(
        await adjust(receiptId, '-1', generateUuid(), 'x', otherToken),
      ).toEqual(failure(404, 'RECEIPT_NOT_FOUND'));
      expect((await adjust(receiptId, '0')).status).toBe(422);
      expect((await adjust(receiptId, '-1', generateUuid(), '  ')).status).toBe(
        422,
      );
      expect(await adjustmentEvents(id)).toHaveLength(0);
    });

    it('keeps an existing refund within the excess left after a reduction', async () => {
      // 4M collected on a 3M invoice; 800k of the 1M excess refunded.
      const id = invoice();
      const receiptId = await receiptOn(id);
      await receiptOn(id, transfer);
      await receiptOn(id);
      const refunds = app.get<InvoiceRefundRepository>(
        INVOICE_REFUND_DI_TOKEN.REPOSITORY,
      );
      await refunds.insertOnce(
        InvoiceRefund.record({
          invoiceId: id,
          landlordId: owner,
          amount: RefundVndAmount.of(800_000),
          occurredAt: new Date(),
          actorId: owner,
          reason: 'Returned the extra cash',
          idempotency: RefundIdempotency.of(generateUuid(), 'b'.repeat(64)),
        }),
      );

      expect(await adjust(receiptId, '-200001')).toEqual(
        failure(409, 'ADJUSTMENT_CONFLICTS_REFUND'),
      );
      expect(await adjustmentEvents(id)).toHaveLength(0);
      expect((await adjust(receiptId, '-200000')).status).toBe(201);
      expect(await adjustmentEvents(id)).toHaveLength(1);
    });
  });
});
