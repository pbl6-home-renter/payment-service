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
import { InvoiceRefundTypeormEntity } from 'modules/invoice-refund/infrastructure/persistence/invoice-refund.typeorm-entity';
import { LedgerEntryTypeormEntity } from 'modules/receipt-ledger/infrastructure/persistence/ledger-entry.typeorm-entity';

@Module({})
class IntegrationInfrastructureModule {}

const owner = generateUuid();
const otherLandlord = generateUuid();
const serviceToken = 'excess-refund-integration-test';
const INVOICE_TOTAL = '3000000';
const overpayment = {
  amount: '3100000',
  method: 'cash',
  occurredAt: '2026-12-01T02:00:00.000Z',
  note: 'Tenant paid 100k too much',
};
const refundOf = (amount: string, reason = 'Returned the overpayment') => ({
  amount,
  occurredAt: '2026-12-02T02:00:00.000Z',
  reason,
});

// P14_EXCESS_REFUND_TEST_DATABASE_URL=postgres://.../p14_excess_refunds_test npm test -- --runInBand --roots test/integration --testPathPattern excess-refund
jest.setTimeout(20_000);

describe('P14-07c excess refund API (PostgreSQL)', () => {
  let app: INestApplication;
  let peer: Server;
  let database: DataSource;
  let paymentUrl: string;
  let ownerToken: string;
  let otherToken: string;
  let lockedToken: string;
  const invoices = new Map<string, Uuid>();

  beforeAll(async () => {
    const databaseUrl = process.env.P14_EXCESS_REFUND_TEST_DATABASE_URL;
    if (
      !databaseUrl ||
      new URL(databaseUrl).pathname !== '/p14_excess_refunds_test'
    ) {
      throw new Error(
        'P14_EXCESS_REFUND_TEST_DATABASE_URL must point at a disposable p14_excess_refunds_test database',
      );
    }

    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'excess-refund-test' };
    const issuer = 'excess-refund-test-identity';
    const audience = 'excess-refund-test-payment';
    const token = (sub: Uuid, status: UserStatus) =>
      new SignJWT({ status, role: UserRole.LANDLORD })
        .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
        .setSubject(sub)
        .setIssuer(issuer)
        .setAudience(audience)
        .setExpirationTime('5m')
        .sign(privateKey);
    [ownerToken, otherToken, lockedToken] = await Promise.all([
      token(owner, UserStatus.ACTIVE),
      token(otherLandlord, UserStatus.ACTIVE),
      token(owner, UserStatus.LOCKED),
    ]);

    peer = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const invoiceId = url.pathname.replace(
        /^\/internal\/payment\/invoices\//,
        '',
      );
      const landlordId = invoices.get(invoiceId);
      response.setHeader('content-type', 'application/json');
      if (url.pathname === '/jwks') {
        response.end(JSON.stringify({ keys: [jwk] }));
      } else if (request.headers['x-service-token'] !== serviceToken) {
        response.writeHead(401).end();
      } else if (
        !landlordId ||
        landlordId !== url.searchParams.get('actorId')
      ) {
        response
          .writeHead(404)
          .end(JSON.stringify({ code: 'INVOICE_NOT_FOUND' }));
      } else {
        response.end(
          JSON.stringify({
            statusCode: 200,
            code: 'INVOICE_PAYMENT_CONTEXT_FETCHED',
            data: {
              invoiceId,
              landlordId,
              invoiceStatus: 'issued',
              totalAmount: INVOICE_TOTAL,
              tenantIds: [],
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

  async function call(invoiceId: string, endpoint: string, init: RequestInit) {
    const response = await fetch(
      paymentUrl + '/api/v1/payments/invoices/' + invoiceId + '/' + endpoint,
      init,
    );
    return {
      status: response.status,
      body: (await response.json()) as Record<string, unknown>,
    };
  }

  function post(
    invoiceId: string,
    endpoint: 'manual-receipts' | 'refunds',
    body: object,
    key: string = generateUuid(),
    token = ownerToken,
  ) {
    return call(invoiceId, endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
        'Idempotency-Key': key,
      },
      body: JSON.stringify(body),
    });
  }

  function summary(invoiceId: string) {
    return call(invoiceId, 'summary', {
      headers: { Authorization: 'Bearer ' + ownerToken },
    });
  }

  /** An issued 3,000,000 VND invoice already paid 3,100,000 VND in cash. */
  async function overpaidInvoice(): Promise<Uuid> {
    const invoiceId = generateUuid();
    invoices.set(invoiceId, owner);
    expect((await post(invoiceId, 'manual-receipts', overpayment)).status).toBe(
      201,
    );
    return invoiceId;
  }

  function refundRows(invoiceId: Uuid) {
    return database
      .getRepository(InvoiceRefundTypeormEntity)
      .find({ where: { invoiceId } });
  }

  function failure(status: number, code: string) {
    return { status, body: { statusCode: status, code } };
  }

  it('records the 100k excess and keeps the invoice paid', async () => {
    const invoiceId = await overpaidInvoice();
    const ledgerBefore = await database
      .getRepository(LedgerEntryTypeormEntity)
      .count({ where: { invoiceId } });

    const result = await post(invoiceId, 'refunds', refundOf('100000'));

    expect(result).toEqual({
      status: 201,
      body: {
        statusCode: 201,
        code: 'PAYMENT_REFUND_RECORDED',
        data: {
          id: expect.any(String),
          kind: 'refund',
          amount: '100000',
          reason: 'Returned the overpayment',
          occurredAt: '2026-12-02T02:00:00.000Z',
        },
      },
    });
    expect((await summary(invoiceId)).body.data).toEqual({
      totalAmount: '3000000',
      collectedAmount: '3100000',
      remainingAmount: '0',
      excessAmount: '0',
      refundedAmount: '100000',
      collectionStatus: 'paid',
    });
    expect(
      await database
        .getRepository(LedgerEntryTypeormEntity)
        .count({ where: { invoiceId } }),
    ).toBe(ledgerBefore);
    const [row] = await refundRows(invoiceId);
    expect(row.actorId).toBe(owner);
  });

  it('rejects 101k and stores nothing', async () => {
    const invoiceId = await overpaidInvoice();

    expect(await post(invoiceId, 'refunds', refundOf('100001'))).toMatchObject(
      failure(409, 'REFUND_EXCEEDS_EXCESS'),
    );
    expect(await refundRows(invoiceId)).toHaveLength(0);
  });

  it('lets only one of two concurrent 60k refunds through', async () => {
    const invoiceId = await overpaidInvoice();

    const results = await Promise.all([
      post(invoiceId, 'refunds', refundOf('60000')),
      post(invoiceId, 'refunds', refundOf('60000')),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)).toMatchObject(
      failure(409, 'REFUND_EXCEEDS_EXCESS'),
    );
    expect(await refundRows(invoiceId)).toHaveLength(1);
  });

  it('replays a retry with the same key and refuses a different payload', async () => {
    const invoiceId = await overpaidInvoice();
    const key = generateUuid();

    const first = await post(invoiceId, 'refunds', refundOf('100000'), key);
    const [retry, concurrentRetry] = await Promise.all([
      post(invoiceId, 'refunds', refundOf('100000'), key),
      post(invoiceId, 'refunds', refundOf('100000'), key),
    ]);

    expect(retry).toEqual(first);
    expect(concurrentRetry).toEqual(first);
    expect(await refundRows(invoiceId)).toHaveLength(1);
    expect(
      await post(invoiceId, 'refunds', refundOf('50000'), key),
    ).toMatchObject(failure(409, 'IDEMPOTENCY_KEY_REUSED'));
  });

  it('hides the invoice from another landlord and refuses a locked one', async () => {
    const invoiceId = await overpaidInvoice();

    expect(
      await post(
        invoiceId,
        'refunds',
        refundOf('10000'),
        generateUuid(),
        otherToken,
      ),
    ).toMatchObject(failure(404, 'INVOICE_NOT_FOUND'));
    expect(
      (
        await post(
          invoiceId,
          'refunds',
          refundOf('10000'),
          generateUuid(),
          lockedToken,
        )
      ).status,
    ).toBe(403);
    expect(await refundRows(invoiceId)).toHaveLength(0);
  });

  it('validates the body and the Idempotency-Key', async () => {
    const invoiceId = await overpaidInvoice();

    for (const body of [
      refundOf('0'),
      refundOf('-1000'),
      refundOf('10000', '   '),
      { ...refundOf('10000'), occurredAt: '02/12/2026' },
      { ...refundOf('10000'), evidenceUrl: 'https://example.com/a.jpg' },
    ]) {
      expect((await post(invoiceId, 'refunds', body)).status).toBe(422);
    }
    expect(
      (await post(invoiceId, 'refunds', refundOf('10000'), 'not-a-uuid'))
        .status,
    ).toBe(422);
    expect(await refundRows(invoiceId)).toHaveLength(0);
  });
});
