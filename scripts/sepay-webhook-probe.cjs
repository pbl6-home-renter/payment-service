// After npm run build: node scripts/sepay-webhook-probe.cjs [--gateway]
// --gateway also requires a build in the sibling api-gateway repo.
require('reflect-metadata');

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHmac, randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { createServer } = require('node:net');
const { resolve } = require('node:path');
const { Readable } = require('node:stream');
const { setTimeout: delay } = require('node:timers/promises');
const { gzipSync } = require('node:zlib');
const { Global, Module } = require('@nestjs/common');
const { ConfigModule } = require('@nestjs/config');
const { Test } = require('@nestjs/testing');
const { DocumentBuilder, SwaggerModule } = require('@nestjs/swagger');
const { json, urlencoded } = require('express');

const dist = resolve(__dirname, '../dist');
require('tsconfig-paths').register({ baseUrl: dist, paths: { '*': ['*'] } });

const { HealthModule } = require('modules/health/health.module');
const {
  SEPAY_WEBHOOK_PATH,
} = require('modules/sepay-webhook/presentation/http/constants/sepay-webhook.constants');
const {
  sepayWebhookRawBody,
} = require('modules/sepay-webhook/presentation/http/middleware/sepay-webhook-raw-body.middleware');
const {
  SepayWebhookModule,
} = require('modules/sepay-webhook/sepay-webhook.module');
const {
  SEPAY_WEBHOOK_DI_TOKEN,
} = require('modules/sepay-webhook/sepay-webhook.di-token');
const {
  ApiConfigService,
} = require('shared/infrastructure/config/api-config.service');
const {
  LoggingExceptionFilter,
} = require('shared/presentation/http/filters/error-handling-exception.filter');
const {
  ResponseTransformInterceptor,
} = require('shared/presentation/http/interceptors/response-transform.interceptor');
const {
  requestBodyErrorMiddleware,
} = require('shared/presentation/http/middleware/request-body-error.middleware');
const {
  createRequestBodyNormalizeMiddleware,
} = require('shared/presentation/http/middleware/request-body-normalize.middleware');
const {
  createRequestBodyVerifier,
} = require('shared/presentation/http/middleware/request-body-verify.util');
const {
  AppValidationPipe,
} = require('shared/presentation/http/pipes/app-validation.pipe');
const { SecurityModule } = require('shared/security.module');
const { Reflector } = require('@nestjs/core');

const secret = randomBytes(32).toString('hex');
const webhookPath = '/api/v1/' + SEPAY_WEBHOOK_PATH;
const fixture = {
  id: 1,
  gateway: 'Sandbox',
  accountNumber: '****4321',
  transferType: 'in',
  transferAmount: 10000,
  code: null,
  content: 'Chuyển tiền thử',
};
const body = Buffer.from(JSON.stringify(fixture, null, 2) + '\n');
const reordered = Buffer.from(
  JSON.stringify(Object.fromEntries(Object.entries(fixture).reverse())),
);

async function startPayment(ingestPort) {
  class ProbeDependencies {}
  Global()(ProbeDependencies);
  const providers = [ApiConfigService];
  if (ingestPort) {
    providers.push({
      provide: SEPAY_WEBHOOK_DI_TOKEN.INGEST,
      useValue: ingestPort,
    });
  }
  Module({ providers, exports: providers })(ProbeDependencies);

  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      ProbeDependencies,
      SecurityModule,
      HealthModule,
      SepayWebhookModule,
    ],
  }).compile();
  const app = module.createNestApplication({
    bodyParser: false,
    logger: false,
  });
  app.setGlobalPrefix('api/v1');
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.post(webhookPath, sepayWebhookRawBody);
  const emptyBodyRequests = new WeakSet();
  const verify = createRequestBodyVerifier(emptyBodyRequests);
  app.use(json({ limit: '10mb', strict: false, verify }));
  app.use(urlencoded({ limit: '10mb', extended: true, verify }));
  app.use(requestBodyErrorMiddleware);
  app.use(createRequestBodyNormalizeMiddleware(emptyBodyRequests));
  expressApp.post('/probe/body', (request, response) => {
    response.json(request.body);
  });
  app.useGlobalPipes(new AppValidationPipe());
  app.useGlobalFilters(new LoggingExceptionFilter());
  app.useGlobalInterceptors(
    new ResponseTransformInterceptor(app.get(Reflector)),
  );
  return app;
}

function sign(
  rawBody,
  timestamp = String(Math.floor(Date.now() / 1000)),
  key = secret,
) {
  const signature = createHmac('sha256', key)
    .update(Buffer.concat([Buffer.from(timestamp + '.'), rawBody]))
    .digest('hex');
  return {
    'Content-Type': 'application/json',
    'X-SePay-Timestamp': timestamp,
    'X-SePay-Signature': 'sha256=' + signature,
  };
}

async function check(
  base,
  label,
  rawBody,
  headers,
  expectedStatus,
  path = webhookPath,
) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers,
    body: rawBody,
    duplex: 'half',
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, expectedStatus, label);
  const text = await response.text();
  if (expectedStatus === 200) {
    assert.ok(text === '{"success":true}', 'SePay success body differs');
  } else {
    assert.ok(
      !text.includes(fixture.accountNumber),
      'Account leaked in response',
    );
    assert.ok(!text.includes(secret), 'Secret leaked in response');
  }
  console.log(`PASS ${label} — HTTP ${response.status}`);
  return text;
}

async function startGateway(paymentBase) {
  const reservation = createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const { port } = reservation.address();
  reservation.close();
  await once(reservation, 'close');

  const gateway = spawn(process.execPath, ['dist/main.js'], {
    cwd: resolve(__dirname, '../../api-gateway'),
    env: { PORT: String(port), PAYMENT_SERVICE_URL: paymentBase },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}`;
  try {
    for (
      let attempt = 0;
      attempt < 50 && gateway.exitCode === null;
      attempt++
    ) {
      const response = await fetch(base + '/health', {
        signal: AbortSignal.timeout(1000),
      }).catch(() => undefined);
      if (response?.ok) {
        await response.body.cancel();
        return { base, gateway };
      }
      await delay(100);
    }
    throw new Error(
      'Gateway did not start. Build api-gateway before running the probe.',
    );
  } catch (error) {
    gateway.kill();
    throw error;
  }
}

async function run() {
  process.env.JWKS_URL = 'http://127.0.0.1:1/jwks';
  const placeholder = 'replace_with_webhook_hmac_secret';
  process.env.SEPAY_WEBHOOK_SECRET = placeholder;
  const withoutSecret = await startPayment({
    async ingest() {
      throw new Error('Ingest must not be called with a placeholder secret');
    },
  });
  try {
    await withoutSecret.listen(0, '127.0.0.1');
    await check(
      await withoutSecret.getUrl(),
      'webhook secret unavailable',
      body,
      sign(body, undefined, placeholder),
      503,
    );
  } finally {
    await withoutSecret.close();
  }

  process.env.SEPAY_WEBHOOK_SECRET = secret;
  const withoutIngest = await startPayment();
  try {
    await withoutIngest.listen(0, '127.0.0.1');
    await check(
      await withoutIngest.getUrl(),
      'ingest unavailable',
      body,
      sign(body),
      503,
    );
  } finally {
    await withoutIngest.close();
  }

  let calls = 0;
  let outcome = 'stored';
  const app = await startPayment({
    async ingest(transfer) {
      calls++;
      assert.ok(
        transfer.content === fixture.content,
        'Transfer memo was altered',
      );
      if (outcome === 'error') throw new Error('Simulated persistence failure');
      return outcome;
    },
  });
  try {
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const invalidJson = Buffer.from('{unsigned or malformed');
    const missingSignature = sign(invalidJson);
    delete missingSignature['X-SePay-Signature'];
    const missingTimestamp = sign(invalidJson);
    delete missingTimestamp['X-SePay-Timestamp'];
    const now = Math.floor(Date.now() / 1000);
    const oversized = Buffer.alloc(16 * 1024 + 1, 32);
    const compressed = gzipSync(body);
    const outbound = Buffer.from(
      JSON.stringify({ ...fixture, transferType: 'out' }),
    );
    const invalidAmount = Buffer.from(
      JSON.stringify({ ...fixture, transferAmount: '10000' }),
    );

    await check(
      base,
      'missing signature before JSON parsing',
      invalidJson,
      missingSignature,
      401,
    );
    await check(
      base,
      'missing timestamp before JSON parsing',
      invalidJson,
      missingTimestamp,
      401,
    );
    await check(
      base,
      'wrong signature before JSON parsing',
      invalidJson,
      sign(body),
      401,
    );
    await check(
      base,
      'expired timestamp',
      invalidJson,
      sign(invalidJson, String(now - 301)),
      401,
    );
    await check(
      base,
      'future timestamp',
      invalidJson,
      sign(invalidJson, String(now + 360)),
      401,
    );
    await check(base, 'signed bytes changed', reordered, sign(body), 401);
    await check(base, 'oversized body', oversized, sign(oversized), 413);
    await check(
      base,
      'compressed body',
      compressed,
      {
        ...sign(compressed),
        'Content-Encoding': 'gzip',
      },
      415,
    );
    await check(
      base,
      'authenticated malformed JSON',
      invalidJson,
      sign(invalidJson),
      400,
    );
    const jsonArray = Buffer.from('[]');
    const invalidBody = await check(
      base,
      'authenticated JSON array is rejected as an invalid request body',
      jsonArray,
      sign(jsonArray),
      400,
    );
    assert.equal(JSON.parse(invalidBody).code, 'INVALID_REQUEST_BODY');
    await check(
      base,
      'authenticated body with unsupported media type',
      body,
      { ...sign(body), 'Content-Type': 'text/plain' },
      415,
    );
    await check(base, 'outbound transfer', outbound, sign(outbound), 422);
    await check(
      base,
      'invalid amount',
      invalidAmount,
      sign(invalidAmount),
      422,
    );
    assert.equal(calls, 0, 'A rejected request called ingest');

    await check(base, 'stored transfer with whitespace', body, sign(body), 200);
    outcome = 'duplicate';
    await check(base, 'replay of stored transfer', body, sign(body), 200);
    await check(
      base,
      'verified with reordered fields',
      reordered,
      sign(reordered),
      200,
    );
    outcome = 'error';
    await check(base, 'persistence failed', body, sign(body), 500);
    assert.equal(calls, 4, 'Each valid delivery calls ingest once');

    const health = await fetch(base + '/api/v1/payment/health');
    const healthBody = await health.json();
    assert.equal(healthBody.code, 'HEALTH_CHECK_PASSED');
    assert.equal(healthBody.statusCode, 200);
    const commonBody = await fetch(base + '/probe/body', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ probe: 'x'.repeat(oversized.length) }),
    });
    assert.equal(commonBody.status, 200);
    assert.equal((await commonBody.json()).probe.length, oversized.length);
    const formBody = await fetch(base + '/probe/body', {
      method: 'POST',
      body: new URLSearchParams({ probe: 'form-parser' }),
    });
    assert.equal(formBody.status, 200);
    assert.deepEqual(await formBody.json(), { probe: 'form-parser' });
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const operation = document.paths[webhookPath].post;
    assert.equal(operation.operationId, 'postSePayTestModeWebhook');
    assert.deepEqual(operation.security, []);
    assert.deepEqual(operation.parameters.map(({ name }) => name).sort(), [
      'X-SePay-Signature',
      'X-SePay-Timestamp',
    ]);
    const { schemas } = document.components;
    assert.deepEqual(
      schemas.SepayWebhookReceiveResponseDto.properties.success,
      { type: 'boolean', enum: [true] },
    );
    console.log(
      'PASS regular JSON/form parsers, response envelope, and webhook Swagger',
    );

    if (process.argv.includes('--gateway')) {
      const { base: gatewayBase, gateway } = await startGateway(base);
      try {
        outcome = 'stored';
        await check(
          gatewayBase,
          'Gateway forwards raw bytes and both headers',
          body,
          sign(body),
          200,
        );
        await check(
          gatewayBase,
          'Gateway forwards distinct signed bytes',
          reordered,
          sign(reordered),
          200,
        );
        await check(
          gatewayBase,
          'Gateway streams a chunked signed body',
          Readable.toWeb(
            Readable.from([body.subarray(0, 24), body.subarray(24)]),
          ),
          sign(body),
          200,
        );
        await check(
          gatewayBase,
          'Gateway streams a chunked signed body with a trailing slash',
          Readable.toWeb(Readable.from([body])),
          sign(body),
          200,
          webhookPath + '/',
        );
        await check(
          gatewayBase,
          'Gateway forwards tampered bytes',
          reordered,
          sign(body),
          401,
        );
        await check(
          gatewayBase,
          'Gateway missing signature',
          invalidJson,
          missingSignature,
          401,
        );
        assert.equal(calls, 8, 'Gateway rejections must not call ingest');
      } finally {
        gateway.kill();
      }
    }
  } finally {
    await app.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
