import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type INestApplication, Module } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { exportSPKI, generateKeyPair, SignJWT } from 'jose';
import { DataSource, type Repository } from 'typeorm';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { generateUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { typeOrmBaseOptions } from 'shared/infrastructure/database/typeorm-base-options';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { ResponseTransformInterceptor } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import { AppValidationPipe } from 'shared/presentation/http/pipes/app-validation.pipe';
import { SecurityModule } from 'shared/security.module';
import { ReceivingConnectionStatus } from 'modules/receiving-connection/domain/enums/receiving-connection-status.enum';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { ReceivingConnectionTypeormEntity } from 'modules/receiving-connection/infrastructure/persistence/receiving-connection.typeorm-entity';
import { RECEIVING_CONNECTION_DI_TOKEN } from 'modules/receiving-connection/receiving-connection.di-token';
import { ReceivingConnectionModule } from 'modules/receiving-connection/receiving-connection.module';

@Module({})
class IntegrationInfrastructureModule {}

const path = '/api/v1/payments/receiving-account';
const landlord = generateUuid();
const otherLandlord = generateUuid();
const first = {
  id: '11000000-0000-4000-8000-000000000001',
  bank_code: 'ACB',
  account_number: '0000000101',
  account_holder_name: 'SANDBOX FIXTURE A',
  active: true,
  va_only: false,
};
const second = {
  ...first,
  id: '11000000-0000-4000-8000-000000000002',
  bank_code: 'MB',
  account_number: '0000000102',
  account_holder_name: 'SANDBOX FIXTURE B',
  active: false,
};
const vaOnly = {
  ...first,
  id: '11000000-0000-4000-8000-000000000003',
  account_number: '0000000103',
  va_only: true,
};
const input = (account: typeof first) => ({
  bankCode: account.bank_code,
  accountNumber: account.account_number,
});

// P14_RECEIVING_ACCOUNT_TEST_DATABASE_URL=postgres://... npm test -- --runInBand --roots test/integration --runTestsByPath test/integration/receiving-account.spec.ts
jest.setTimeout(20_000);

describe('P14-04b receiving account API (PostgreSQL)', () => {
  let app: INestApplication;
  let sepay: Server;
  let db: DataSource;
  let rows: Repository<ReceivingConnectionTypeormEntity>;
  let repository: ReceivingConnectionRepository;
  let base: string;
  let ownerToken: string;
  let otherToken: string;
  let lockedToken: string;
  let pendingToken: string;
  let tenantToken: string;
  let sepayRequests: number;
  let sepayTimesOut: boolean;

  beforeAll(async () => {
    const url = process.env.P14_RECEIVING_ACCOUNT_TEST_DATABASE_URL;
    if (!url || new URL(url).pathname !== '/p14_receiving_account_test') {
      throw new Error('Use a disposable p14_receiving_account_test database');
    }

    const issuer = 'receiving-account-test-identity';
    const audience = 'receiving-account-test-payment';
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const token = (sub: Uuid, status: UserStatus, role = UserRole.LANDLORD) =>
      new SignJWT({ role, status })
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuer(issuer)
        .setAudience(audience)
        .setSubject(sub)
        .setExpirationTime('10m')
        .sign(privateKey);
    [ownerToken, otherToken, lockedToken, pendingToken, tenantToken] =
      await Promise.all([
        token(landlord, UserStatus.ACTIVE),
        token(otherLandlord, UserStatus.ACTIVE),
        token(landlord, UserStatus.LOCKED),
        token(landlord, UserStatus.PENDING_VERIFICATION),
        token(generateUuid(), UserStatus.ACTIVE, UserRole.TENANT),
      ]);

    sepay = createServer((request, response) => {
      sepayRequests++;
      if (sepayTimesOut) return;

      const address = new URL(request.url ?? '/', 'http://localhost');
      if (
        request.method !== 'GET' ||
        address.pathname !== '/v2/bank-accounts' ||
        request.headers.authorization !== 'Bearer local-sepay-fixture'
      ) {
        response.writeHead(401).end();
        return;
      }
      response.setHeader('Content-Type', 'application/json');
      response.end(
        JSON.stringify({
          status: 'success',
          data: [first, second, vaOnly].filter(
            (account) =>
              account.account_number === address.searchParams.get('q'),
          ),
        }),
      );
    });
    await new Promise<void>((resolve, reject) => {
      sepay.once('error', reject);
      sepay.listen(0, '127.0.0.1', resolve);
    });
    const { port } = sepay.address() as AddressInfo;

    const fixture = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          ...typeOrmBaseOptions,
          url,
          migrationsRun: true,
        }),
        SecurityModule,
        ReceivingConnectionModule,
        {
          module: IntegrationInfrastructureModule,
          global: true,
          providers: [
            {
              provide: ApiConfigService,
              useValue: {
                auth: {
                  publicKey: await exportSPKI(publicKey),
                  issuer,
                  audience,
                },
                sepay: {
                  apiBaseUrl: 'http://127.0.0.1:' + port,
                  apiToken: 'local-sepay-fixture',
                  timeoutMs: 500,
                  maxRetries: 0,
                },
              },
            },
            { provide: UNIT_OF_WORK_DI_TOKEN, useClass: TypeOrmUnitOfWork },
          ],
          exports: [ApiConfigService, UNIT_OF_WORK_DI_TOKEN],
        },
      ],
    }).compile();
    app = fixture.createNestApplication({ logger: false });
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new LoggingExceptionFilter());
    app.useGlobalPipes(new AppValidationPipe());
    app.useGlobalInterceptors(
      new ResponseTransformInterceptor(app.get(Reflector)),
    );
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    db = app.get(DataSource);
    rows = db.getRepository(ReceivingConnectionTypeormEntity);
    repository = app.get<ReceivingConnectionRepository>(
      RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY,
    );
  });

  beforeEach(async () => {
    sepayRequests = 0;
    sepayTimesOut = false;
    await db.query('TRUNCATE receiving_connections');
  });

  afterAll(async () => {
    await app?.close();
    if (sepay?.listening) {
      await new Promise<void>((resolve, reject) => {
        sepay.close((error) => (error ? reject(error) : resolve()));
        sepay.closeAllConnections();
      });
    }
  });

  async function request(token?: string, body?: Record<string, unknown>) {
    const response = await fetch(base + path, {
      method: body ? 'PUT' : 'GET',
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    return { status: response.status, body: await response.json() };
  }

  it('returns null for an unconfigured owner and limits reads to the current landlord', async () => {
    expect(await request(ownerToken)).toEqual({
      status: 200,
      body: {
        statusCode: 200,
        code: 'PAYMENT_RECEIVING_ACCOUNT_FETCHED',
        data: null,
      },
    });
    expect(await request()).toMatchObject({
      status: 401,
      body: { code: 'UNAUTHORIZED' },
    });
    expect(await request(tenantToken)).toMatchObject({
      status: 403,
      body: { code: 'FORBIDDEN' },
    });

    const created = await request(ownerToken, input(first));
    expect(created).toEqual({
      status: 200,
      body: {
        statusCode: 200,
        code: 'PAYMENT_RECEIVING_ACCOUNT_SAVED',
        data: {
          id: expect.any(String),
          bankCode: first.bank_code,
          accountNumber: first.account_number,
          accountName: first.account_holder_name,
          status: 'active',
        },
      },
    });
    expect(await request(lockedToken)).toMatchObject({
      status: 200,
      body: {
        code: 'PAYMENT_RECEIVING_ACCOUNT_FETCHED',
        data: created.body.data,
      },
    });
    expect(await request(otherToken)).toMatchObject({
      status: 200,
      body: { data: null },
    });
    expect(sepayRequests).toBe(1);
  });

  it('rejects locked, pending and non-landlord writers and validates the request DTO', async () => {
    expect(await request(lockedToken, input(first))).toMatchObject({
      status: 403,
      body: { code: 'ACCOUNT_LOCKED' },
    });
    for (const token of [pendingToken, tenantToken]) {
      expect(await request(token, input(first))).toMatchObject({
        status: 403,
        body: { code: 'FORBIDDEN' },
      });
    }
    for (const body of [
      { ...input(first), landlordId: otherLandlord },
      { ...input(first), bankCode: ' ' },
      { ...input(first), accountNumber: 101 },
      { ...input(first), accountNumber: '001' },
    ]) {
      expect(await request(ownerToken, body)).toMatchObject({
        status: 422,
        body: { code: 'VALIDATION_FAILED' },
      });
    }
    expect(sepayRequests).toBe(0);
    expect(await rows.count()).toBe(0);
  });

  it('keeps the active connection after a mismatch, VA-only account or SePay timeout', async () => {
    const current = (await request(ownerToken, input(first))).body.data;
    for (const body of [
      { ...input(second), bankCode: 'VCB' },
      { ...input(second), accountNumber: '0000009999' },
      input(vaOnly),
    ]) {
      expect(await request(ownerToken, body)).toMatchObject({
        status: 422,
        body: { code: 'PAYMENT_ACCOUNT_UNAVAILABLE' },
      });
    }
    sepayTimesOut = true;
    expect(await request(ownerToken, input(second))).toMatchObject({
      status: 503,
      body: { code: 'DEPENDENCY_UNAVAILABLE' },
    });
    expect(await request(ownerToken)).toMatchObject({
      body: { data: current },
    });
    expect(await rows.count()).toBe(1);
  });

  it('switches to the verified account, monitors the old account and reuses it on return', async () => {
    const initial = (
      await request(ownerToken, { ...input(first), bankCode: 'acb' })
    ).body.data;
    const start = Date.now();
    const changed = await request(ownerToken, input(second));
    const end = Date.now();
    expect(changed.status).toBe(200);
    expect(await request(ownerToken)).toMatchObject({
      body: { data: changed.body.data },
    });
    const monitored = await rows.findOneByOrFail({ id: initial.id });
    const windowMs = 30 * 24 * 60 * 60 * 1000;
    expect(monitored.status).toBe(ReceivingConnectionStatus.MONITORED);
    expect(monitored.monitorUntil!.getTime()).toBeGreaterThanOrEqual(
      start + windowMs,
    );
    expect(monitored.monitorUntil!.getTime()).toBeLessThanOrEqual(
      end + windowMs,
    );
    expect(await request(otherToken, input(first))).toMatchObject({
      status: 409,
      body: { code: 'PAYMENT_ACCOUNT_ALREADY_ASSIGNED' },
    });

    expect(await request(ownerToken, input(first))).toMatchObject({
      status: 200,
      body: { data: initial },
    });
    expect(await request(ownerToken, input(first))).toMatchObject({
      status: 200,
      body: { data: initial },
    });
    expect(await rows.count()).toBe(2);
    expect(await rows.findOneByOrFail({ id: initial.id })).toMatchObject({
      status: ReceivingConnectionStatus.ACTIVE,
      monitorUntil: null,
    });
  });

  it('reserves the provider account even after the original connection is closed', async () => {
    const { body } = await request(ownerToken, input(first));
    await request(ownerToken, input(second));
    const old = (await repository.findById(body.data.id))!;
    old.close();
    await repository.save(old);

    expect(await request(otherToken, input(first))).toMatchObject({
      status: 409,
      body: { code: 'PAYMENT_ACCOUNT_ALREADY_ASSIGNED' },
    });
    expect(await rows.count()).toBe(2);
  });

  it('serializes the first two saves of the same account for a landlord', async () => {
    const [left, right] = await Promise.all([
      request(ownerToken, input(first)),
      request(ownerToken, input(first)),
    ]);
    expect([left.status, right.status]).toEqual([200, 200]);
    expect(left.body.data.id).toBe(right.body.data.id);
    expect(await rows.count()).toBe(1);
  });

  it('keeps one active connection when two different first saves compete', async () => {
    const [left, right] = await Promise.all([
      request(ownerToken, input(first)),
      request(ownerToken, input(second)),
    ]);
    expect([left.status, right.status]).toEqual([200, 200]);
    const active = await rows.findBy({
      status: ReceivingConnectionStatus.ACTIVE,
    });
    expect(active).toHaveLength(1);
    expect(
      await rows.countBy({ status: ReceivingConnectionStatus.MONITORED }),
    ).toBe(1);
    expect(await request(ownerToken)).toMatchObject({
      body: { data: { id: active[0].id } },
    });
  });

  it('maps the provider unique index conflict when two landlords compete', async () => {
    const save = repository.save.bind(repository);
    let ready = 0;
    let release!: () => void;
    const bothReady = new Promise<void>((resolve) => {
      release = resolve;
    });
    // Both transactions pass the ownership check before either can insert.
    const race = jest
      .spyOn(repository, 'save')
      .mockImplementation(async (connection, context) => {
        if (++ready === 2) release();
        await bothReady;
        await save(connection, context);
      });
    try {
      const results = await Promise.all([
        request(ownerToken, input(first)),
        request(otherToken, input(first)),
      ]);
      expect(results.find(({ status }) => status === 200)).toBeDefined();
      expect(results.find(({ status }) => status === 409)).toMatchObject({
        body: { code: 'PAYMENT_ACCOUNT_ALREADY_ASSIGNED' },
      });
      expect(await rows.count()).toBe(1);
    } finally {
      release();
      race.mockRestore();
    }
  });

  it('rolls back monitoring if PostgreSQL fails after the replacement was verified', async () => {
    const current = (await request(ownerToken, input(first))).body.data;
    await db.query(`
      CREATE FUNCTION p14_reject_receiving_account_insert() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'integration fixture'; END; $$
    `);
    await db.query(`
      CREATE TRIGGER p14_reject_receiving_account_insert
      BEFORE INSERT ON receiving_connections
      FOR EACH ROW EXECUTE FUNCTION p14_reject_receiving_account_insert()
    `);
    try {
      expect(await request(ownerToken, input(second))).toMatchObject({
        status: 500,
      });
      expect(sepayRequests).toBe(2);
      expect(await request(ownerToken)).toMatchObject({
        body: { data: current },
      });
      expect(await rows.count()).toBe(1);
      expect(await rows.findOneByOrFail({ id: current.id })).toMatchObject({
        monitorUntil: null,
      });
    } finally {
      await db.query(
        'DROP TRIGGER p14_reject_receiving_account_insert ON receiving_connections',
      );
      await db.query('DROP FUNCTION p14_reject_receiving_account_insert()');
    }
  });

  it('publishes the contract operation IDs and nullable GET response in Swagger', () => {
    const swagger = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addBearerAuth().build(),
    );
    expect(swagger.paths[path]).toMatchObject({
      get: {
        operationId: 'getPaymentReceivingAccount',
        responses: {
          '200': {
            content: {
              'application/json': {
                schema: {
                  properties: {
                    data: {
                      oneOf: [
                        {
                          $ref: '#/components/schemas/PaymentReceivingAccountResponseDto',
                        },
                        { type: 'object', nullable: true, enum: [null] },
                      ],
                    },
                  },
                },
              },
            },
          },
        },
      },
      put: { operationId: 'putPaymentReceivingAccount' },
    });
  });
});
