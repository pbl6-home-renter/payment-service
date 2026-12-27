import 'reflect-metadata';
import assert from 'node:assert/strict';
import { RequestMethod } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { CqrsModule } from '@nestjs/cqrs';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ManualReceiptRecordCommandHandler } from 'modules/invoice-collection/application/commands/manual-receipt-record/manual-receipt-record.command.handler';
import { InvoiceCollectionInternalController } from 'modules/invoice-collection/presentation/http/controllers/invoice-collection-internal.controller';
import { InvoiceCollectionListInternalQueryHandler } from 'modules/invoice-collection/application/queries/invoice-collection-list-internal/invoice-collection-list-internal.query.handler';
import { INVOICE_COLLECTION_BATCH_READ } from 'modules/invoice-collection/application/ports/invoice-collection-batch-read.port';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import { ServiceTokenGuard } from 'shared/presentation/guards/service-token.guard';
import { JwtAuthGuard } from 'shared/presentation/guards/jwt-auth.guard';
import { RolesGuard } from 'shared/presentation/guards/roles.guard';
import { ActiveUserGuard } from 'shared/presentation/guards/active-user.guard';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { AccessTokenVerifier } from 'shared/infrastructure/security/access-token-verifier.service';
import { ResponseTransformInterceptor } from 'shared/presentation/http/interceptors/response-transform.interceptor';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { AppValidationPipe } from 'shared/presentation/http/pipes/app-validation.pipe';

async function main() {
  let queries = 0;
  const module = await Test.createTestingModule({
    imports: [CqrsModule.forRoot()],
    controllers: [InvoiceCollectionInternalController],
    providers: [
      InvoiceCollectionListInternalQueryHandler,
      { provide: ManualReceiptRecordCommandHandler, useValue: {} },
      {
        provide: INVOICE_COLLECTION_BATCH_READ,
        useValue: {
          getBatchTotals: async (ids: string[]) => {
            queries++;
            return ids.map((invoiceId) => ({
              invoiceId,
              collectedAmount: '0',
              refundedAmount: '0',
            }));
          },
        },
      },
    ],
  }).compile();
  const app = module.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  const reflector = new Reflector();
  const verifier = {
    verify: async () => {
      throw new Error(
        'Internal batch must not invoke JWT verification or Tenancy',
      );
    },
  };
  app.useGlobalGuards(
    new ServiceTokenGuard(reflector, {
      auth: { serviceToken: 'statistics-test-token' },
    } as ApiConfigService),
    new JwtAuthGuard(reflector, verifier as unknown as AccessTokenVerifier),
    new RolesGuard(reflector),
    new ActiveUserGuard(reflector),
  );
  app.setGlobalPrefix('api/v1', {
    exclude: [{ path: 'internal/(.*)', method: RequestMethod.ALL }],
  });
  app.set('query parser', 'extended');
  app.useGlobalPipes(new AppValidationPipe());
  app.useGlobalInterceptors(new ResponseTransformInterceptor(reflector));
  app.useGlobalFilters(new LoggingExceptionFilter());
  try {
    await app.listen(0, '127.0.0.1');
    const base = `${await app.getUrl()}/internal/payments/invoice-collections`;
    const id = generateUuid(),
      second = generateUuid();
    const headers = { 'x-service-token': 'statistics-test-token' };
    for (const auth of [
      {},
      { 'x-service-token': 'wrong' },
      { Authorization: 'Bearer ordinary-user-token' },
    ]) {
      assert.equal(
        (await fetch(`${base}?invoiceIds=${id}`, { headers: auth })).status,
        401,
      );
    }
    assert.equal(queries, 0);
    for (const qs of [
      '',
      'invoiceIds=',
      'invoiceIds=bad',
      `invoiceIds=${id},`,
      `invoiceIds=${id}&invoiceIds=${second}`,
      `invoiceIds=${id}&landlordId=${second}`,
      `invoiceIds=${Array.from({ length: 101 }, () => generateUuid()).join(',')}`,
    ]) {
      assert.equal((await fetch(`${base}?${qs}`, { headers })).status, 422, qs);
    }
    assert.equal(queries, 0);
    const response = await fetch(
      `${base}?invoiceIds=${id},${id.toUpperCase()},${second}`,
      { headers },
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.code, 'INVOICE_COLLECTIONS_FETCHED');
    assert.deepEqual(
      body.data.items,
      [id, second].map((invoiceId) => ({
        invoiceId,
        collectedAmount: '0',
        refundedAmount: '0',
      })),
    );
    const hundred = await fetch(
      `${base}?invoiceIds=${Array.from({ length: 100 }, () => generateUuid()).join(',')}`,
      { headers },
    );
    assert.equal(hundred.status, 200);
    assert.equal((await hundred.json()).data.items.length, 100);
    assert.equal(
      (
        await fetch(
          `${await app.getUrl()}/api/v1/internal/payments/invoice-collections?invoiceIds=${id}`,
          { headers },
        )
      ).status,
      404,
    );
    console.log(
      'Collection batch HTTP passed: service token required, no user JWT or Tenancy callback, DTO limits, deduplication, envelope',
    );
  } finally {
    await app.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
