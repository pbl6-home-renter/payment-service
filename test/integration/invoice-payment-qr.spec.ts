import { OutboxModule } from 'modules/outbox/outbox.module';
import { OutboxTestModule } from '../support/outbox-test.module';
import type { INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { exportJWK, exportSPKI, generateKeyPair, SignJWT } from 'jose';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DataSource } from 'typeorm';
import { InvoiceCollectionModule } from 'modules/invoice-collection/invoice-collection.module';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import type { PaymentQrIssuanceRepository } from 'modules/payment-reference/domain/repositories/payment-qr-issuance.repository';
import { PaymentCode } from 'modules/payment-reference/domain/value-objects/payment-code.vo';
import { PaymentQrIssuanceTypeormEntity } from 'modules/payment-reference/infrastructure/persistence/payment-qr-issuance.typeorm-entity';
import { PaymentReferenceTypeormEntity } from 'modules/payment-reference/infrastructure/persistence/payment-reference.typeorm-entity';
import { PAYMENT_REFERENCE_DI_TOKEN } from 'modules/payment-reference/payment-reference.di-token';
import { PaymentReferenceModule } from 'modules/payment-reference/payment-reference.module';
import type { InvoicePaymentQrResponseDto } from 'modules/payment-reference/presentation/http/responses/invoice-payment-qr.response.dto';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { RECEIVING_CONNECTION_DI_TOKEN } from 'modules/receiving-connection/receiving-connection.di-token';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { generateUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { typeOrmBaseOptions } from 'shared/infrastructure/database/typeorm-base-options';
import { InternalHttpModule } from 'shared/infrastructure/http/internal-http.module';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { ResponseTransformInterceptor } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import { AppValidationPipe } from 'shared/presentation/http/pipes/app-validation.pipe';
import { SecurityModule } from 'shared/security.module';

class QrIntegrationInfrastructureModule {}

const landlord = generateUuid();
const tenant = generateUuid();
const foreignUser = generateUuid();
const firstAccount = {
  id: '14050000-0000-4000-8000-000000000001',
  bank_code: 'BIDV',
  account_number: '0000000511',
  account_holder_name: 'QR FIXTURE A',
  va_only: false,
  active: true,
};
const secondAccount = {
  ...firstAccount,
  id: '14050000-0000-4000-8000-000000000002',
  bank_code: 'MB',
  account_number: '0000000512',
  account_holder_name: 'QR FIXTURE B',
};

interface QrEnvelope {
  statusCode: number;
  code: string;
  data: InvoicePaymentQrResponseDto;
}

// P14_QR_TEST_DATABASE_URL=postgres://.../p14_invoice_qr_test npm test -- --runInBand --roots test/integration --runTestsByPath test/integration/invoice-payment-qr.spec.ts
jest.setTimeout(20_000);

describe('P14-05b invoice payment QR (PostgreSQL)', () => {
  const invoices = new Map<string, InvoiceContext>();
  let tenancyStatus: number | undefined;
  let lastInvoiceAction: string | null;
  let app: INestApplication;
  let peer: Server;
  let db: DataSource;
  let paymentUrl: string;
  let landlordToken: string;
  let tenantToken: string;
  let outsideToken: string;
  let lockedToken: string;
  let pendingToken: string;
  let connections: ReceivingConnectionRepository;

  beforeAll(async () => {
    const url = process.env.P14_QR_TEST_DATABASE_URL;
    if (!url || new URL(url).pathname !== '/p14_invoice_qr_test') {
      throw new Error('Use a disposable p14_invoice_qr_test database');
    }

    const issuer = 'qr-test-identity';
    const audience = 'qr-test-payment';
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = {
      ...(await exportJWK(publicKey)),
      alg: 'RS256',
      kid: 'qr-test-key',
    };
    const sign = (id: Uuid, role: UserRole, status = UserStatus.ACTIVE) =>
      new SignJWT({ role, status })
        .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
        .setSubject(id)
        .setIssuer(issuer)
        .setAudience(audience)
        .setExpirationTime('10m')
        .sign(privateKey);

    [landlordToken, tenantToken, outsideToken, lockedToken, pendingToken] =
      await Promise.all([
        sign(landlord, UserRole.LANDLORD),
        sign(tenant, UserRole.TENANT),
        sign(foreignUser, UserRole.TENANT),
        sign(landlord, UserRole.LANDLORD, UserStatus.LOCKED),
        sign(landlord, UserRole.LANDLORD, UserStatus.PENDING_VERIFICATION),
      ]);

    peer = createServer((request, response) => {
      const address = new URL(request.url ?? '/', 'http://localhost');
      const reply = (status: number, body: object) => {
        response.writeHead(status, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(body));
      };
      if (address.pathname === '/jwks') {
        return reply(200, { keys: [jwk] });
      }
      if (address.pathname === '/v2/bank-accounts') {
        return reply(200, {
          status: 'success',
          data: [firstAccount, secondAccount].filter(
            (account) =>
              account.account_number === address.searchParams.get('q'),
          ),
        });
      }

      const invoicePath = '/internal/payment/invoices/';
      if (
        !address.pathname.startsWith(invoicePath) ||
        request.headers['x-service-token'] !== 'qr-test-service'
      ) {
        return reply(401, { code: 'UNAUTHORIZED' });
      }
      const actor = address.searchParams.get('actorId');
      const action = address.searchParams.get('action');
      const invoice = invoices.get(address.pathname.slice(invoicePath.length));
      lastInvoiceAction = action;
      if (tenancyStatus) {
        return reply(tenancyStatus, { code: 'FIXTURE_UNAVAILABLE' });
      }
      const canAccess =
        invoice &&
        (actor === invoice.landlordId ||
          (action === InvoiceAction.CREATE_QR &&
            invoice.tenantIds.some((id) => id === actor)));
      if (!canAccess) {
        return reply(404, { code: 'INVOICE_NOT_FOUND' });
      }
      return reply(200, {
        data: { ...invoice, totalAmount: String(invoice.totalAmount) },
      });
    });
    await new Promise<void>((resolve, reject) => {
      peer.once('error', reject);
      peer.listen(
        Number(process.env.P14_QR_TEST_PEER_PORT ?? 0),
        '127.0.0.1',
        resolve,
      );
    });
    const peerUrl = 'http://127.0.0.1:' + (peer.address() as AddressInfo).port;

    const fixture = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          ...typeOrmBaseOptions,
          url,
          migrationsRun: true,
        }),
        SecurityModule,
        PaymentReferenceModule,
        InvoiceCollectionModule,
        {
          module: QrIntegrationInfrastructureModule,
          global: true,
          imports: [InternalHttpModule],
          providers: [
            {
              provide: ApiConfigService,
              useValue: {
                auth: {
                  publicKey: await exportSPKI(publicKey),
                  issuer,
                  audience,
                  serviceToken: 'qr-test-service',
                },
                peerServices: { tenancyUrl: peerUrl, timeoutMs: 1000 },
                sepay: {
                  apiBaseUrl: peerUrl,
                  apiToken: 'local-sepay-fixture',
                  timeoutMs: 1000,
                  maxRetries: 0,
                },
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
    await app.listen(
      Number(process.env.P14_QR_TEST_PAYMENT_PORT ?? 0),
      '127.0.0.1',
    );
    paymentUrl = await app.getUrl();
    db = app.get(DataSource);
    connections = app.get(RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY);
  });

  beforeEach(async () => {
    invoices.clear();
    tenancyStatus = undefined;
    lastInvoiceAction = null;
    await db.query(
      'TRUNCATE payment_qr_issuances, payment_references, receiving_connections, invoice_collection_locks, receipt_ledger_entries, money_receipt_sepay_identities, money_receipts',
    );
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await app?.close();
    if (peer?.listening) {
      await new Promise<void>((resolve) => peer.close(() => resolve()));
    }
  });

  function addInvoice(overrides: Partial<InvoiceContext> = {}) {
    const invoice: InvoiceContext = {
      invoiceId: generateUuid(),
      invoiceStatus: InvoiceStatus.ISSUED,
      landlordId: landlord,
      tenantIds: [tenant],
      totalAmount: 3_000_000,
      ...overrides,
    };
    invoices.set(invoice.invoiceId, invoice);
    return invoice.invoiceId;
  }

  function getQr(invoiceId: string, token = tenantToken) {
    const base = process.env.P14_QR_TEST_GATEWAY_URL ?? paymentUrl;
    return request<QrEnvelope>(
      base + '/api/v1/payments/invoices/' + invoiceId + '/qr',
      {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      },
    );
  }

  function setAccount(account = firstAccount) {
    return request(paymentUrl + '/api/v1/payments/receiving-account', {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer ' + landlordToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        bankCode: account.bank_code,
        accountNumber: account.account_number,
      }),
    });
  }

  function recordReceipt(invoiceId: Uuid, amount: string) {
    return request(
      paymentUrl +
        '/api/v1/payments/invoices/' +
        invoiceId +
        '/manual-receipts',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + landlordToken,
          'Content-Type': 'application/json',
          'Idempotency-Key': generateUuid(),
        },
        body: JSON.stringify({
          amount,
          method: 'cash',
          occurredAt: new Date().toISOString(),
          note: 'QR fixture cash receipt',
        }),
      },
    );
  }

  async function expectQrWrites(references: number, issuances: number) {
    expect(await db.getRepository(PaymentReferenceTypeormEntity).count()).toBe(
      references,
    );
    expect(await db.getRepository(PaymentQrIssuanceTypeormEntity).count()).toBe(
      issuances,
    );
  }

  async function expectQrError(
    invoiceId: string,
    status: number,
    code: string,
    token = tenantToken,
  ) {
    expect(await getQr(invoiceId, token)).toMatchObject({
      status,
      body: { statusCode: status, code },
    });
    await expectQrWrites(0, 0);
  }

  it('keeps the code, applies partial receipts, and retains both receiving accounts in history', async () => {
    const invoiceId = addInvoice();
    expect((await setAccount()).status).toBe(200);
    const initial = await getQr(invoiceId, landlordToken);
    const code = initial.body.data.code;
    expect(code).toMatch(/^RTF[A-HJ-NP-Z2-9]{10}$/);
    expect(initial.body).toEqual({
      statusCode: 200,
      code: 'PAYMENT_QR_FETCHED',
      data: {
        code,
        amount: '3000000',
        bankCode: firstAccount.bank_code,
        accountNumber: firstAccount.account_number,
        accountName: firstAccount.account_holder_name,
        qrUrl: expect.any(String),
      },
    });
    expect(initial.cacheControl).toBe('no-store');
    expect(lastInvoiceAction).toBe(InvoiceAction.CREATE_QR);
    expect((await getQr(invoiceId)).body.data).toEqual(initial.body.data);
    expect((await recordReceipt(invoiceId, '1000000')).status).toBe(201);
    expect((await getQr(invoiceId)).body.data).toMatchObject({
      code,
      amount: '2000000',
    });

    const firstConnection = await connections.findActiveByLandlord(landlord);
    expect((await setAccount(secondAccount)).status).toBe(200);
    const secondConnection = await connections.findActiveByLandlord(landlord);
    const switched = (await getQr(invoiceId)).body.data;
    expect(switched).toMatchObject({
      code,
      amount: '2000000',
      accountNumber: secondAccount.account_number,
    });
    expectQrUrl(switched);
    const reference = await db
      .getRepository(PaymentReferenceTypeormEntity)
      .findOneByOrFail({ invoiceId });
    expect(reference).toMatchObject({ code, landlordId: landlord });
    const history = await db
      .getRepository(PaymentQrIssuanceTypeormEntity)
      .find({
        where: { paymentReferenceId: reference.id },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
    expect(
      history.map((row) => [
        row.receivingConnectionId,
        row.amount,
        row.issuedByUserId,
      ]),
    ).toEqual([
      [firstConnection?.id, 3_000_000, landlord],
      [firstConnection?.id, 3_000_000, tenant],
      [firstConnection?.id, 2_000_000, tenant],
      [secondConnection?.id, 2_000_000, tenant],
    ]);
  });

  it('returns a single code with two matching issuances for simultaneous GETs', async () => {
    const invoiceId = addInvoice();
    expect((await setAccount()).status).toBe(200);
    const [first, second] = await Promise.all([
      getQr(invoiceId),
      getQr(invoiceId),
    ]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body).toEqual(second.body);
    expectQrUrl(first.body.data);
    await expectQrWrites(1, 2);
    const reference = await db
      .getRepository(PaymentReferenceTypeormEntity)
      .findOneByOrFail({ invoiceId });
    const connection = await connections.findActiveByLandlord(landlord);
    const history = await db
      .getRepository(PaymentQrIssuanceTypeormEntity)
      .find();
    expect(reference.code).toBe(first.body.data.code);
    expect(history).toEqual(
      Array.from({ length: 2 }, () =>
        expect.objectContaining({
          paymentReferenceId: reference.id,
          receivingConnectionId: connection?.id,
          amount: Number(first.body.data.amount),
        }),
      ),
    );
  });

  it('uses the newly committed account when a switch holds the landlord lock', async () => {
    const invoiceId = addInvoice();
    expect((await setAccount()).status).toBe(200);
    const save = connections.save.bind(connections);
    const lock = connections.lockByLandlord.bind(connections);
    const switched = checkpoint();
    const releaseSwitch = checkpoint();
    const qrWaiting = checkpoint();
    jest
      .spyOn(connections, 'save')
      .mockImplementation(async (connection, context) => {
        await save(connection, context);
        if (
          connection.bankAccount.accountNumber === secondAccount.account_number
        ) {
          switched.resolve();
          await releaseSwitch.promise;
        }
      });
    const accountRequest = setAccount(secondAccount);
    await Promise.race([switched.promise, accountRequest]);
    const acquireLandlordLock = jest
      .spyOn(connections, 'lockByLandlord')
      .mockImplementationOnce((id, context) => {
        qrWaiting.resolve();
        return lock(id, context);
      });
    const qrRequest = getQr(invoiceId);
    try {
      await Promise.race([qrWaiting.promise, qrRequest]);
    } finally {
      releaseSwitch.resolve();
    }
    const [account, qr] = await Promise.all([accountRequest, qrRequest]);
    expect(acquireLandlordLock).toHaveBeenCalledTimes(1);
    expect(account.status).toBe(200);
    expect(qr.status).toBe(200);
    expect(qr.body.data.accountNumber).toBe(secondAccount.account_number);
    expectQrUrl(qr.body.data);
    const active = await connections.findActiveByLandlord(landlord);
    expect(
      await db.getRepository(PaymentQrIssuanceTypeormEntity).find(),
    ).toEqual([expect.objectContaining({ receivingConnectionId: active?.id })]);
  });

  it('rejects a QR waiting on a concurrent cancellation reservation', async () => {
    const invoiceId = addInvoice();
    expect((await setAccount()).status).toBe(200);
    const unitOfWork = app.get<IUnitOfWork>(UNIT_OF_WORK_DI_TOKEN);
    const locks = app.get<InvoiceCollectionLockRepository>(
      RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY,
    );
    const getLock = locks.getOrCreateForUpdate.bind(locks);
    const reserved = checkpoint();
    const qrWaiting = checkpoint();
    const reservation = unitOfWork.run(async (context) => {
      const lock = await getLock(invoiceId, landlord, context);
      lock.reserveVoid(generateUuid(), 0);
      await locks.save(lock, context);
      reserved.resolve();
      await qrWaiting.promise;
    });
    await Promise.race([reserved.promise, reservation]);
    const acquireInvoiceLock = jest
      .spyOn(locks, 'getOrCreateForUpdate')
      .mockImplementationOnce((id, owner, context) => {
        qrWaiting.resolve();
        return getLock(id, owner, context);
      });
    const qrRequest = expectQrError(invoiceId, 409, 'INVOICE_PAYMENT_CLOSING');
    try {
      await Promise.race([qrWaiting.promise, qrRequest]);
    } finally {
      qrWaiting.resolve();
    }
    await Promise.all([reservation, qrRequest]);
    expect(acquireInvoiceLock).toHaveBeenCalledTimes(1);
  });

  it('rejects unauthenticated, locked, inactive, and foreign actors', async () => {
    const invoiceId = addInvoice();
    expect((await setAccount()).status).toBe(200);
    await expectQrError(invoiceId, 401, 'UNAUTHORIZED', '');
    await expectQrError(invoiceId, 403, 'ACCOUNT_LOCKED', lockedToken);
    expect(lastInvoiceAction).toBeNull();
    await expectQrError(invoiceId, 403, 'FORBIDDEN', pendingToken);
    expect(lastInvoiceAction).toBeNull();
    await expectQrError(invoiceId, 404, 'INVOICE_NOT_FOUND', outsideToken);
    await expectQrError(generateUuid(), 404, 'INVOICE_NOT_FOUND');
  });

  it.each([InvoiceStatus.PENDING, InvoiceStatus.VOID, InvoiceStatus.PAID])(
    'rejects a Tenancy invoice with status %s',
    async (invoiceStatus) => {
      const invoiceId = addInvoice({ invoiceStatus });
      expect((await setAccount()).status).toBe(200);
      await expectQrError(invoiceId, 409, 'INVOICE_NOT_ISSUED', landlordToken);
    },
  );

  it.each([3_000_000, 3_500_000])(
    'rejects an invoice after collecting %i VND',
    async (collected) => {
      const invoiceId = addInvoice();
      expect((await setAccount()).status).toBe(200);
      expect((await recordReceipt(invoiceId, String(collected))).status).toBe(
        201,
      );
      await expectQrError(invoiceId, 409, 'INVOICE_FULLY_PAID');
    },
  );

  it('rejects a legacy issued zero-VND invoice', async () => {
    await expectQrError(
      addInvoice({ totalAmount: 0 }),
      409,
      'INVOICE_FULLY_PAID',
    );
  });

  it('rejects a landlord with no active account and fails closed when Tenancy is unavailable', async () => {
    const invoiceId = addInvoice();
    await expectQrError(invoiceId, 409, 'PAYMENT_ACCOUNT_NOT_CONFIGURED');
    tenancyStatus = 503;
    await expectQrError(invoiceId, 503, 'DEPENDENCY_UNAVAILABLE');
  });

  it('retries a real unique code collision and bounds retries when all codes collide', async () => {
    expect((await setAccount()).status).toBe(200);
    const existing = PaymentCode.parse('RTFABCDEFGH23');
    const replacement = PaymentCode.parse('RTFKHMN4567PQ');
    const codes = jest
      .spyOn(PaymentCode, 'generate')
      .mockReturnValueOnce(existing)
      .mockReturnValueOnce(existing)
      .mockReturnValueOnce(replacement);
    expect((await getQr(addInvoice())).body.data.code).toBe(existing.value);
    const fresh = await getQr(addInvoice());
    expect(fresh.status).toBe(200);
    expect(fresh.body.data.code).toBe(replacement.value);
    expect(codes).toHaveBeenCalledTimes(3);

    const failedInvoice = addInvoice();
    codes.mockClear().mockReturnValue(existing);
    expect(await getQr(failedInvoice)).toMatchObject({
      status: 503,
      body: { statusCode: 503, code: 'DEPENDENCY_UNAVAILABLE' },
    });
    expect(codes).toHaveBeenCalledTimes(5);
    await expectQrWrites(2, 2);
  });

  it('rolls back the reference and history when issuance fails after inserting both', async () => {
    const invoiceId = addInvoice();
    expect((await setAccount()).status).toBe(200);
    const issuances = app.get<PaymentQrIssuanceRepository>(
      PAYMENT_REFERENCE_DI_TOKEN.QR_ISSUANCE_REPOSITORY,
    );
    const persist = issuances.save.bind(issuances);
    jest
      .spyOn(issuances, 'save')
      .mockImplementationOnce(async (issuance, context) => {
        await persist(issuance, context);
        throw new Error('rollback fixture');
      });
    await expectQrError(invoiceId, 500, 'INTERNAL_SERVER_ERROR');
    expect((await getQr(invoiceId)).status).toBe(200);
    await expectQrWrites(1, 1);
  });
});

async function request<T = unknown>(url: string, options?: RequestInit) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(5000),
  });
  return {
    status: response.status,
    body: (await response.json()) as T,
    cacheControl: response.headers.get('Cache-Control'),
  };
}

function checkpoint() {
  let resolve!: () => void;
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function expectQrUrl(data: InvoicePaymentQrResponseDto) {
  const url = new URL(data.qrUrl);
  expect(url.origin + url.pathname).toBe('https://qr.sepay.vn/img');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    acc: data.accountNumber,
    bank: data.bankCode,
    amount: data.amount,
    des: data.code,
  });
}
