import { OutboxModule } from 'modules/outbox/outbox.module';
import { OutboxTestModule } from '../support/outbox-test.module';
import { createServer, type Server } from 'node:http';
import { type INestApplication, Module } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CqrsModule } from '@nestjs/cqrs';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { DataSource } from 'typeorm';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { generateUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { typeOrmBaseOptions } from 'shared/infrastructure/database/typeorm-base-options';
import { InternalHttpModule } from 'shared/infrastructure/http/internal-http.module';
import { configureSwagger } from 'shared/presentation/http/bootstrap/swagger';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { ResponseTransformInterceptor } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import { AppValidationPipe } from 'shared/presentation/http/pipes/app-validation.pipe';
import { SecurityModule } from 'shared/security.module';
import { InvoiceCollectionModule } from 'modules/invoice-collection/invoice-collection.module';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import { AllocationSource } from 'modules/receipt-ledger/domain/enums/allocation-source.enum';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import { LedgerEntryTypeormEntity } from 'modules/receipt-ledger/infrastructure/persistence/ledger-entry.typeorm-entity';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import { ReceivingConnection } from 'modules/receiving-connection/domain/entities/receiving-connection.entity';
import { PaymentEnvironment } from 'modules/receiving-connection/domain/enums/payment-environment.enum';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';
import { RECEIVING_CONNECTION_DI_TOKEN } from 'modules/receiving-connection/receiving-connection.di-token';

@Module({})
class IntegrationInfrastructureModule {}

const owner = generateUuid();
const otherLandlord = generateUuid();
const serviceToken = 'receipt-review-integration-test';
const occurredAt = new Date('2026-12-05T10:00:00Z');
const reviewPath = '/payments/receipts/review';
const reason = 'Matched transfer against the bank statement';
const amount = 3_150_000;

// P14_RECEIPT_REVIEW_TEST_DATABASE_URL=postgres://.../p14_receipt_review_test npm test -- --runInBand --roots test/integration --runTestsByPath test/integration/receipt-review.spec.ts
jest.setTimeout(20_000);

describe('P14-07d review and allocation API (PostgreSQL)', () => {
  let app: INestApplication;
  let peer: Server;
  let database: DataSource;
  let receiptRepo: MoneyReceiptRepository;
  let connections: ReceivingConnectionRepository;
  let invoiceLocks: InvoiceCollectionLockRepository;
  let unitOfWork: IUnitOfWork;
  let paymentUrl: string;
  let ownerToken: string;
  let otherToken: string;
  let lockedToken: string;
  let tenantToken: string;
  let account: ReceivingConnection;
  let otherAccount: ReceivingConnection;
  const invoices = new Map<
    Uuid,
    { landlordId: Uuid; invoiceStatus: InvoiceStatus }
  >();
  const tenancyCalls: Array<{ invoiceId: Uuid; action: string | null }> = [];
  let tenancyUnavailable = false;

  beforeAll(async () => {
    const databaseUrl = process.env.P14_RECEIPT_REVIEW_TEST_DATABASE_URL;
    if (
      !databaseUrl ||
      new URL(databaseUrl).pathname !== '/p14_receipt_review_test'
    ) {
      throw new Error(
        'P14_RECEIPT_REVIEW_TEST_DATABASE_URL must point at a disposable p14_receipt_review_test database',
      );
    }

    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'receipt-review-test' };
    const issuer = 'receipt-review-test-identity';
    const audience = 'receipt-review-test-payment';
    const token = (
      sub: Uuid,
      status = UserStatus.ACTIVE,
      role = UserRole.LANDLORD,
    ) =>
      new SignJWT({ status, role })
        .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
        .setSubject(sub)
        .setIssuer(issuer)
        .setAudience(audience)
        .setExpirationTime('5m')
        .sign(privateKey);
    [ownerToken, otherToken, lockedToken, tenantToken] = await Promise.all([
      token(owner),
      token(otherLandlord),
      token(owner, UserStatus.LOCKED),
      token(generateUuid(), UserStatus.ACTIVE, UserRole.TENANT),
    ]);

    peer = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const invoiceId = url.pathname.replace(
        /^\/internal\/payment\/invoices\//,
        '',
      ) as Uuid;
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
        tenancyCalls.push({
          invoiceId,
          action: url.searchParams.get('action'),
        });
        response.end(
          JSON.stringify({
            statusCode: 200,
            code: 'INVOICE_PAYMENT_CONTEXT_FETCHED',
            data: {
              ...invoice,
              invoiceId,
              totalAmount: '3000000',
              tenantIds: [],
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
                enableSwagger: true,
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
    configureSwagger(app, app.get(ApiConfigService));
    await app.listen(0, '127.0.0.1');
    paymentUrl = await app.getUrl();
    database = app.get(DataSource);
    receiptRepo = app.get(MONEY_RECEIPT_DI_TOKEN.REPOSITORY);
    connections = app.get(RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY);
    invoiceLocks = app.get(
      RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY,
    );
    unitOfWork = app.get(UNIT_OF_WORK_DI_TOKEN);
  });

  beforeEach(async () => {
    await database.query(
      'TRUNCATE receipt_ledger_entries, money_receipt_sepay_identities, money_receipts, receiving_connections, invoice_collection_locks',
    );
    invoices.clear();
    tenancyCalls.length = 0;
    tenancyUnavailable = false;
    account = await createConnection(owner, '0000000101');
    otherAccount = await createConnection(otherLandlord, '0000000102');
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await app?.close();
    if (peer?.listening) {
      await new Promise<void>((resolve, reject) =>
        peer.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  async function createConnection(landlordId: Uuid, accountNumber: string) {
    const connection = ReceivingConnection.createVerified({
      landlordId,
      environment: PaymentEnvironment.SANDBOX,
      providerAccountId: generateUuid(),
      bankAccount: BankAccount.create({
        bankCode: 'MB',
        accountNumber,
        accountName: 'Sandbox fixture',
      }),
    });
    await connections.save(connection);
    return connection;
  }

  async function createReceipt(
    connection: ReceivingConnection | null,
    landlordId = connection?.landlordId,
    content: string | null = null,
  ) {
    const receipt = MoneyReceipt.recordSepay({
      providerTransactionId: generateUuid(),
      providerAccountId: connection?.providerAccountId,
      bankReference: generateUuid(),
      landlordId,
      receivingConnectionId: connection?.id,
      occurredAt,
      amount: VndAmount.of(amount),
      content,
      rawPayload: {
        accountNumber: 'private-account-fixture',
        content: 'private-transfer-fixture',
      },
    });
    return (await receiptRepo.insertOnce(receipt)).receipt;
  }

  function invoice(
    invoiceStatus = InvoiceStatus.ISSUED,
    landlordId = owner,
  ): Uuid {
    const id = generateUuid();
    invoices.set(id, { landlordId, invoiceStatus });
    return id;
  }

  async function request(path: string, token = ownerToken, payload?: object) {
    const response = await fetch(paymentUrl + '/api/v1' + path, {
      method: payload ? 'POST' : 'GET',
      headers: {
        ...(token ? { authorization: 'Bearer ' + token } : {}),
        ...(payload ? { 'content-type': 'application/json' } : {}),
      },
      body: payload ? JSON.stringify(payload) : undefined,
    });
    return { status: response.status, body: await response.json() };
  }

  const allocate = (
    receiptId: Uuid,
    invoiceId: Uuid,
    token = ownerToken,
    note = reason,
  ) =>
    request(`/payments/receipts/${receiptId}/allocations`, token, {
      invoiceId,
      reason: note,
    });
  const ledgerRows = (receiptId: Uuid) =>
    database.getRepository(LedgerEntryTypeormEntity).findBy({ receiptId });
  const error = (status: number, code: string) => ({
    status,
    body: { statusCode: status, code },
  });

  it('pages ties by descending UUID and retains PostgreSQL timestamp microseconds', async () => {
    const tied = await Promise.all([
      createReceipt(account),
      createReceipt(account),
      createReceipt(account),
    ]);
    const newest = await createReceipt(account, owner, 'Sanitized description');
    await database.query(
      "UPDATE money_receipts SET occurred_at = occurred_at + interval '1 microsecond' WHERE id = $1",
      [newest.id],
    );
    const ordered = [
      newest.id,
      ...tied
        .map((item) => item.id)
        .sort()
        .reverse(),
    ];
    const first = await request(reviewPath + '?limit=1');
    expect(first).toMatchObject({
      status: 200,
      body: {
        code: 'PAYMENT_RECEIPTS_REVIEW_FETCHED',
        data: {
          items: [
            {
              id: newest.id,
              amount: String(amount),
              occurredAt: occurredAt.toISOString(),
              bankCode: 'MB',
              content: 'Sanitized description',
            },
          ],
        },
      },
    });
    expect(Object.keys(first.body.data.items[0]).sort()).toEqual([
      'amount',
      'bankCode',
      'content',
      'id',
      'occurredAt',
    ]);
    const second = await request(
      reviewPath + '?limit=2&cursor=' + first.body.data.nextCursor,
    );
    const third = await request(
      reviewPath + '?limit=2&cursor=' + second.body.data.nextCursor,
    );
    expect(
      [first, second, third].flatMap((page) =>
        page.body.data.items.map((item: { id: Uuid }) => item.id),
      ),
    ).toEqual(ordered);
    expect(third.body.data.nextCursor).toBeNull();
    expect((await request(reviewPath)).body.data.items).toHaveLength(4);
  });

  it('rejects malformed, empty, and noncanonical cursors', async () => {
    await createReceipt(account);
    await createReceipt(account);
    const page = await request(reviewPath + '?limit=1');
    for (const invalid of ['', 'malformed', page.body.data.nextCursor + '!']) {
      expect(
        await request(reviewPath + '?cursor=' + encodeURIComponent(invalid)),
      ).toEqual(error(422, 'INVALID_CURSOR'));
    }
  });

  it('defaults to 20 items and accepts at most 50 per page', async () => {
    await Promise.all(Array.from({ length: 51 }, () => createReceipt(account)));
    const defaultPage = await request(reviewPath);
    const maxPage = await request(reviewPath + '?limit=50');
    expect(defaultPage.body.data.items).toHaveLength(20);
    expect(defaultPage.body.data.nextCursor).toEqual(expect.any(String));
    expect(maxPage.body.data.items).toHaveLength(50);
    expect(maxPage.body.data.nextCursor).toEqual(expect.any(String));
    expect(await request(reviewPath + '?limit=51')).toEqual(
      error(422, 'VALIDATION_FAILED'),
    );
  });

  it('keeps another landlord, mismatched connection ownership and quarantined receipts out of both routes', async () => {
    const own = await createReceipt(account);
    const other = await createReceipt(otherAccount);
    const quarantined = await createReceipt(null);
    const mismatched = await createReceipt(otherAccount, owner);
    const ownerPage = await request(reviewPath);
    const otherPage = await request(reviewPath, otherToken);
    expect(ownerPage.body.data.items).toEqual([
      expect.objectContaining({ id: own.id, content: null }),
    ]);
    expect(otherPage.body.data.items).toEqual([
      expect.objectContaining({ id: other.id, content: null }),
    ]);
    expect(JSON.stringify(ownerPage.body)).not.toContain(
      'private-transfer-fixture',
    );
    expect(JSON.stringify(ownerPage.body)).not.toContain(
      'private-account-fixture',
    );

    const invoiceId = invoice();
    expect(
      await allocate(
        own.id,
        invoice(InvoiceStatus.ISSUED, otherLandlord),
        otherToken,
      ),
    ).toEqual(error(404, 'RECEIPT_NOT_FOUND'));
    expect(await allocate(quarantined.id, invoiceId)).toEqual(
      error(404, 'RECEIPT_NOT_FOUND'),
    );
    expect(await allocate(mismatched.id, invoiceId)).toEqual(
      error(404, 'RECEIPT_NOT_FOUND'),
    );
    expect(tenancyCalls).toHaveLength(0);
  });

  it('allows a locked landlord to read and rejects writes, tenants and missing authentication', async () => {
    const receipt = await createReceipt(account);
    expect((await request(reviewPath, lockedToken)).body.data.items).toEqual([
      expect.objectContaining({ id: receipt.id }),
    ]);
    expect(await allocate(receipt.id, invoice(), lockedToken)).toEqual(
      error(403, 'ACCOUNT_LOCKED'),
    );
    expect(await request(reviewPath, tenantToken)).toEqual(
      error(403, 'FORBIDDEN'),
    );
    expect(await allocate(receipt.id, invoice(), tenantToken)).toEqual(
      error(403, 'FORBIDDEN'),
    );
    expect(await request(reviewPath, '')).toEqual(error(401, 'UNAUTHORIZED'));
    expect(tenancyCalls).toHaveLength(0);
  });

  it('enforces the request shape and a reason that is nonempty after trim', async () => {
    const receipt = await createReceipt(account);
    const invoiceId = invoice();
    const path = `/payments/receipts/${receipt.id}/allocations`;
    for (const payload of [
      { invoiceId, reason: ' \t ' },
      { invoiceId, reason, unexpected: true },
      { invoiceId: 'invalid', reason },
      { reason },
    ]) {
      expect(await request(path, ownerToken, payload)).toEqual(
        error(422, 'VALIDATION_FAILED'),
      );
    }
    expect(
      await request('/payments/receipts/invalid/allocations', ownerToken, {
        invoiceId,
        reason,
      }),
    ).toMatchObject({ status: 422 });
    expect(await ledgerRows(receipt.id)).toEqual([]);
  });

  it('refuses an invoice owned by someone else and leaves the receipt available', async () => {
    const receipt = await createReceipt(account);
    expect(
      await allocate(receipt.id, invoice(InvoiceStatus.ISSUED, otherLandlord)),
    ).toEqual(error(404, 'INVOICE_NOT_FOUND'));
    expect((await receiptRepo.findById(receipt.id))?.status).toBe(
      MoneyReceiptStatus.NEEDS_REVIEW,
    );
  });

  it.each([InvoiceStatus.PENDING, InvoiceStatus.VOID])(
    'refuses an invoice with status %s',
    async (status) => {
      const receipt = await createReceipt(account);
      expect(await allocate(receipt.id, invoice(status))).toEqual(
        error(409, 'INVOICE_NOT_ISSUED'),
      );
      expect(await ledgerRows(receipt.id)).toEqual([]);
    },
  );

  it('honors the invoice void reservation even when Tenancy still says issued', async () => {
    const receipt = await createReceipt(account);
    const invoiceId = invoice();
    await unitOfWork.run(async (context) => {
      const lock = await invoiceLocks.getOrCreateForUpdate(
        invoiceId,
        owner,
        context,
      );
      lock.reserveVoid(generateUuid(), 0);
      await invoiceLocks.save(lock, context);
    });
    expect(await allocate(receipt.id, invoiceId)).toEqual(
      error(409, 'INVOICE_PAYMENT_CLOSING'),
    );
    expect(await ledgerRows(receipt.id)).toEqual([]);
    expect((await receiptRepo.findById(receipt.id))?.status).toBe(
      MoneyReceiptStatus.NEEDS_REVIEW,
    );
  });

  it('returns 503 when invoice context is unavailable', async () => {
    const receipt = await createReceipt(account);
    tenancyUnavailable = true;
    expect(await allocate(receipt.id, invoice())).toEqual(
      error(503, 'DEPENDENCY_UNAVAILABLE'),
    );
    expect(await ledgerRows(receipt.id)).toEqual([]);
  });

  it('allocates the full amount with an actor and reason, updates summary/history and rejects repeat allocation', async () => {
    const receipt = await createReceipt(account);
    const invoiceId = invoice();
    const path = `/payments/invoices/${invoiceId}`;
    expect((await request(path + '/summary')).body.data.collectedAmount).toBe(
      '0',
    );
    expect(
      await allocate(receipt.id, invoiceId, ownerToken, '  ' + reason + '  '),
    ).toEqual({
      status: 201,
      body: {
        statusCode: 201,
        code: 'PAYMENT_RECEIPT_ALLOCATED',
        data: {
          id: receipt.id,
          invoiceId,
          amount: String(amount),
          method: 'sepay',
          occurredAt: occurredAt.toISOString(),
          status: 'allocated',
        },
      },
    });
    expect(tenancyCalls).toContainEqual({ invoiceId, action: 'write' });
    expect(await ledgerRows(receipt.id)).toEqual([
      expect.objectContaining({
        invoiceId,
        actorId: owner,
        reason,
        allocationSource: AllocationSource.REVIEW,
        amount,
      }),
    ]);
    expect((await request(path + '/summary')).body.data).toMatchObject({
      collectedAmount: String(amount),
      excessAmount: '150000',
    });
    expect((await request(path + '/history')).body.data.items).toEqual([
      expect.objectContaining({
        id: receipt.id,
        amount: String(amount),
        method: 'sepay',
        kind: 'receipt',
      }),
    ]);
    expect((await request(reviewPath)).body.data.items).toEqual([]);
    expect(await allocate(receipt.id, invoice())).toEqual(
      error(409, 'RECEIPT_ALREADY_ALLOCATED'),
    );
  });

  it('commits exactly one allocation when two requests target the same receipt and different invoices', async () => {
    const receipt = await createReceipt(account);
    const firstInvoice = invoice();
    const secondInvoice = invoice();
    let release!: () => void;
    const bothTransactions = new Promise<void>((resolve) => {
      release = resolve;
    });
    let arrivals = 0;
    const findByIdForUpdate = receiptRepo.findByIdForUpdate.bind(receiptRepo);
    jest
      .spyOn(receiptRepo, 'findByIdForUpdate')
      .mockImplementation(async (...args) => {
        if (++arrivals === 2) release();
        await bothTransactions;
        return findByIdForUpdate(...args);
      });
    const outcomes = await Promise.all([
      allocate(receipt.id, firstInvoice),
      allocate(receipt.id, secondInvoice),
    ]);
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([
      201, 409,
    ]);
    expect(outcomes.find((outcome) => outcome.status === 409)).toEqual(
      error(409, 'RECEIPT_ALREADY_ALLOCATED'),
    );
    const winningInvoice = outcomes.find((outcome) => outcome.status === 201)
      ?.body.data.invoiceId;
    expect(await ledgerRows(receipt.id)).toEqual([
      expect.objectContaining({
        invoiceId: winningInvoice,
        amount,
        allocationSource: AllocationSource.REVIEW,
      }),
    ]);
    expect((await receiptRepo.findById(receipt.id))?.status).toBe(
      MoneyReceiptStatus.ALLOCATED,
    );
  });

  it('serves Swagger with the published operation IDs, response statuses and envelopes', async () => {
    const ui = await fetch(paymentUrl + '/api/v1/payment/swagger');
    expect(ui.status).toBe(200);
    expect(await ui.text()).toContain('Swagger UI');
    const response = await fetch(paymentUrl + '/api/v1/payment/swagger/json');
    expect(response.status).toBe(200);
    const { paths } = await response.json();
    const review = paths['/api/v1' + reviewPath].get;
    const allocation =
      paths['/api/v1/payments/receipts/{receiptId}/allocations'].post;
    expect(review.operationId).toBe('getPaymentReceiptsReview');
    expect(allocation.operationId).toBe('postReviewedReceiptAllocation');
    expect(Object.keys(review.responses).sort()).toEqual([
      '200',
      '401',
      '403',
      '422',
    ]);
    expect(Object.keys(allocation.responses).sort()).toEqual([
      '201',
      '401',
      '403',
      '404',
      '409',
      '422',
      '503',
    ]);
    expect(
      review.responses['200'].content['application/json'].schema.properties.code
        .enum,
    ).toEqual(['PAYMENT_RECEIPTS_REVIEW_FETCHED']);
    expect(
      allocation.responses['201'].content['application/json'].schema.properties
        .code.enum,
    ).toEqual(['PAYMENT_RECEIPT_ALLOCATED']);
    expect(review.parameters).toContainEqual(
      expect.objectContaining({
        name: 'limit',
        schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
      }),
    );
    expect(allocation.parameters).toContainEqual(
      expect.objectContaining({
        name: 'receiptId',
        in: 'path',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      }),
    );
  });
});
