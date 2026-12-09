import { OutboxTypeormEntity } from 'modules/outbox/infrastructure/persistence/outbox.typeorm-entity';
import { InvoiceVoidCompleteCommandHandler } from 'modules/invoice-collection/application/commands/invoice-void-complete/invoice-void-complete.command.handler';
import { InvoiceVoidCompleteCommand } from 'modules/invoice-collection/application/commands/invoice-void-complete/invoice-void-complete.command';
import { OutboxModule } from 'modules/outbox/outbox.module';
import { OutboxTestModule } from '../support/outbox-test.module';
import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { CqrsModule, QueryBus } from '@nestjs/cqrs';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { generateUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { typeOrmBaseOptions } from 'shared/infrastructure/database/typeorm-base-options';
import { LoggingExceptionFilter } from 'shared/presentation/http/filters/error-handling-exception.filter';
import { InvoiceSummaryGetQuery } from 'modules/invoice-collection/application/queries/invoice-summary-get/invoice-summary-get.query';
import { CollectionStatus } from 'modules/invoice-collection/domain/enums/collection-status.enum';
import type { InvoiceCollectionSummary } from 'modules/invoice-collection/domain/models/invoice-collection-summary.model';
import { InvoiceCollectionModule } from 'modules/invoice-collection/invoice-collection.module';
import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { DependencyUnavailableException } from 'modules/invoice-context/domain/exceptions/dependency-unavailable.exception';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import { MoneyReceiptReviewReason } from 'modules/money-receipt/domain/enums/money-receipt-review-reason.enum';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import { PaymentQrIssuance } from 'modules/payment-reference/domain/entities/payment-qr-issuance.entity';
import { PaymentReference } from 'modules/payment-reference/domain/entities/payment-reference.entity';
import type { PaymentQrIssuanceRepository } from 'modules/payment-reference/domain/repositories/payment-qr-issuance.repository';
import type { PaymentReferenceRepository } from 'modules/payment-reference/domain/repositories/payment-reference.repository';
import { VndAmount } from 'modules/payment-reference/domain/value-objects/vnd-amount.vo';
import { PAYMENT_REFERENCE_DI_TOKEN } from 'modules/payment-reference/payment-reference.di-token';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import { LedgerEntryTypeormEntity } from 'modules/receipt-ledger/infrastructure/persistence/ledger-entry.typeorm-entity';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import { ReceivingConnection } from 'modules/receiving-connection/domain/entities/receiving-connection.entity';
import { PaymentEnvironment } from 'modules/receiving-connection/domain/enums/payment-environment.enum';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';
import { RECEIVING_CONNECTION_DI_TOKEN } from 'modules/receiving-connection/receiving-connection.di-token';
import { SEPAY_WEBHOOK_PATH } from 'modules/sepay-webhook/presentation/http/constants/sepay-webhook.constants';
import { sepayWebhookRawBody } from 'modules/sepay-webhook/presentation/http/middleware/sepay-webhook-raw-body.middleware';
import { SepayWebhookModule } from 'modules/sepay-webhook/sepay-webhook.module';

class AllocationInfrastructureModule {}

const secret = 'p14-allocation-local-fixture';
const path = '/api/v1/' + SEPAY_WEBHOOK_PATH;
const DAY_MS = 24 * 60 * 60 * 1000;
let nextTransactionId = 600;

interface Landlord {
  id: Uuid;
  connection: ReceivingConnection;
}

// P14_ALLOCATION_TEST_DATABASE_URL=postgres://.../p14_sepay_allocation_test npm test -- --runInBand --roots test/integration --runTestsByPath test/integration/sepay-receipt-allocation.spec.ts
jest.setTimeout(20_000);

describe('P14-06c automatic SePay allocation (PostgreSQL)', () => {
  const invoices = new Map<string, InvoiceContext>();
  let tenancyDown: boolean;
  let app: INestApplication;
  let database: DataSource;
  let url: string;
  let receipts: MoneyReceiptRepository;
  let connections: ReceivingConnectionRepository;
  let references: PaymentReferenceRepository;
  let issuances: PaymentQrIssuanceRepository;
  let locks: InvoiceCollectionLockRepository;
  let unitOfWork: IUnitOfWork;

  const reader: InvoiceContextReader = {
    get: async (invoiceId, actorId) => {
      if (tenancyDown) throw new DependencyUnavailableException();
      const invoice = invoices.get(invoiceId);
      if (!invoice || invoice.landlordId !== actorId) {
        throw new InvoiceNotFoundException();
      }
      return invoice;
    },
  };

  beforeAll(async () => {
    const databaseUrl = process.env.P14_ALLOCATION_TEST_DATABASE_URL;
    if (
      !databaseUrl ||
      new URL(databaseUrl).pathname !== '/p14_sepay_allocation_test'
    ) {
      throw new Error(
        'P14_ALLOCATION_TEST_DATABASE_URL must point at a disposable p14_sepay_allocation_test database',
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
        InvoiceCollectionModule,
        {
          module: AllocationInfrastructureModule,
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
      .useValue(reader)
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
    references = app.get(PAYMENT_REFERENCE_DI_TOKEN.REFERENCE_REPOSITORY);
    issuances = app.get(PAYMENT_REFERENCE_DI_TOKEN.QR_ISSUANCE_REPOSITORY);
    locks = app.get(RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY);
    unitOfWork = app.get(UNIT_OF_WORK_DI_TOKEN);
  });

  beforeEach(async () => {
    tenancyDown = false;
    invoices.clear();
    for (const table of [
      'outbox_messages',
      'receipt_ledger_entries',
      'invoice_refunds',
      'invoice_collection_locks',
      'money_receipts',
      'payment_qr_issuances',
      'payment_references',
      'receiving_connections',
    ]) {
      await database.query(`DELETE FROM ${table}`);
    }
  });

  afterEach(async () => {
    const events = await database.getRepository(OutboxTypeormEntity).find();
    expect(events).toHaveLength(await ledgerCount());
    for (const event of events) {
      expect(event.payload).toMatchObject({
        sourceService: 'payment-service',
        notification: { data: { messageKey: 'payment.received' } },
      });
    }
  });

  afterAll(async () => app?.close());

  async function landlordWithAccount(accountNumber: string): Promise<Landlord> {
    const id = generateUuid();
    return { id, connection: await saveConnection(id, accountNumber) };
  }

  async function saveConnection(landlordId: Uuid, accountNumber: string) {
    const connection = ReceivingConnection.createVerified({
      landlordId,
      environment: PaymentEnvironment.SANDBOX,
      providerAccountId: generateUuid(),
      bankAccount: BankAccount.create({
        bankCode: 'MB',
        accountNumber,
        accountName: 'Allocation fixture',
      }),
    });
    await connections.save(connection);
    return connection;
  }

  /** Issued invoice whose QR was opened on the landlord's current account. */
  async function issuedInvoice(landlord: Landlord, totalAmount: number) {
    const invoiceId = generateUuid();
    invoices.set(invoiceId, {
      invoiceId,
      landlordId: landlord.id,
      totalAmount,
      invoiceStatus: InvoiceStatus.ISSUED,
      tenantIds: [],
    });
    const reference = await references.insertIfAbsent(
      PaymentReference.create({ invoiceId, landlordId: landlord.id }),
    );
    await issuances.save(
      PaymentQrIssuance.create({
        paymentReferenceId: reference.id,
        receivingConnectionId: landlord.connection.id,
        amount: VndAmount.of(totalAmount),
        issuedByUserId: landlord.id,
      }),
    );
    return { invoiceId, code: reference.code.value };
  }

  function transfer(
    account: ReceivingConnection,
    amount: number,
    code: string,
    id = nextTransactionId++,
  ) {
    return {
      id,
      gateway: 'MB',
      accountNumber: account.bankAccount.accountNumber,
      transferType: 'in' as const,
      transferAmount: amount,
      transactionDate: '2026-12-07 09:00:00',
      referenceCode: 'FT' + id,
      code,
      content: `${code} tien phong`,
    };
  }

  async function post(payload: object) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify(payload);
    const signature = createHmac('sha256', secret)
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
    return response.status;
  }

  const summary = (invoiceId: Uuid, landlordId: Uuid) =>
    app
      .get(QueryBus)
      .execute<InvoiceSummaryGetQuery, InvoiceCollectionSummary>(
        new InvoiceSummaryGetQuery(invoiceId, landlordId),
      );
  const ledgerCount = () =>
    database.getRepository(LedgerEntryTypeormEntity).count();
  const receiptOf = (id: number) =>
    receipts.findByProviderTransactionId(String(id));

  it('allocates 1 + 2 million to a 3 million invoice, then records 100 thousand excess', async () => {
    const landlord = await landlordWithAccount('0000060601');
    const { invoiceId, code } = await issuedInvoice(landlord, 3_000_000);

    expect(await post(transfer(landlord.connection, 1_000_000, code))).toBe(
      200,
    );
    expect(await summary(invoiceId, landlord.id)).toMatchObject({
      collectedAmount: 1_000_000,
      remainingAmount: 2_000_000,
      collectionStatus: CollectionStatus.PARTIAL,
    });

    expect(await post(transfer(landlord.connection, 2_000_000, code))).toBe(
      200,
    );
    expect(await summary(invoiceId, landlord.id)).toMatchObject({
      collectedAmount: 3_000_000,
      remainingAmount: 0,
      collectionStatus: CollectionStatus.PAID,
    });

    const late = transfer(landlord.connection, 100_000, code);
    expect(await post(late)).toBe(200);
    expect(await summary(invoiceId, landlord.id)).toMatchObject({
      collectedAmount: 3_100_000,
      excessAmount: 100_000,
      collectionStatus: CollectionStatus.PAID,
    });
    expect(await receiptOf(late.id)).toMatchObject({
      status: MoneyReceiptStatus.ALLOCATED,
      reviewReason: null,
    });
    expect(await ledgerCount()).toBe(3);
  });

  it('writes one allocation for replays and concurrent deliveries', async () => {
    const landlord = await landlordWithAccount('0000060602');
    const { invoiceId, code } = await issuedInvoice(landlord, 500_000);
    const tenantId = generateUuid();
    invoices.get(invoiceId)!.tenantIds = [tenantId, tenantId];
    const payload = transfer(landlord.connection, 500_000, code);

    const statuses = await Promise.all([
      post(payload),
      post(payload),
      post(payload),
    ]);
    expect(statuses).toEqual([200, 200, 200]);
    expect(await post(payload)).toBe(200);
    expect(await ledgerCount()).toBe(1);
    const [event] = await database.getRepository(OutboxTypeormEntity).find();
    expect(event.payload.recipientUserIds).toEqual([landlord.id, tenantId]);
    expect((await summary(invoiceId, landlord.id)).collectedAmount).toBe(
      500_000,
    );
  });

  it("never allocates landlord A's money to landlord B's invoice", async () => {
    const a = await landlordWithAccount('0000060603');
    const b = await landlordWithAccount('0000060604');
    const { invoiceId, code } = await issuedInvoice(b, 1_000_000);
    const payload = transfer(a.connection, 1_000_000, code);

    expect(await post(payload)).toBe(200);
    expect(await receiptOf(payload.id)).toMatchObject({
      status: MoneyReceiptStatus.NEEDS_REVIEW,
      reviewReason: MoneyReceiptReviewReason.UNKNOWN_ACCOUNT,
      landlordId: a.id,
    });
    expect((await summary(invoiceId, b.id)).collectedAmount).toBe(0);
    expect(await ledgerCount()).toBe(0);
  });

  it('allocates money to a replaced account inside its window, not to the new account without a QR', async () => {
    const landlord = await landlordWithAccount('0000060605');
    const { invoiceId, code } = await issuedInvoice(landlord, 2_000_000);
    const old = landlord.connection;
    await unitOfWork.run(async (context) => {
      old.markReplaced(new Date(Date.now() - DAY_MS));
      await connections.save(old, context);
    });
    const current = await saveConnection(landlord.id, '0000060606');

    const toNew = transfer(current, 1_000_000, code);
    expect(await post(toNew)).toBe(200);
    expect(await receiptOf(toNew.id)).toMatchObject({
      status: MoneyReceiptStatus.NEEDS_REVIEW,
      reviewReason: MoneyReceiptReviewReason.UNKNOWN_ACCOUNT,
    });

    const toOld = transfer(old, 1_000_000, code);
    expect(await post(toOld)).toBe(200);
    expect(await receiptOf(toOld.id)).toMatchObject({
      status: MoneyReceiptStatus.ALLOCATED,
    });
    expect((await summary(invoiceId, landlord.id)).collectedAmount).toBe(
      1_000_000,
    );
  });

  it('does not match a replaced account after its window ends', async () => {
    const landlord = await landlordWithAccount('0000060607');
    const { code } = await issuedInvoice(landlord, 1_000_000);
    landlord.connection.markReplaced(new Date(Date.now() - 31 * DAY_MS));
    await connections.save(landlord.connection);

    const payload = transfer(landlord.connection, 1_000_000, code);
    expect(await post(payload)).toBe(200);
    expect(await receiptOf(payload.id)).toMatchObject({
      status: MoneyReceiptStatus.QUARANTINED,
    });
    expect(await ledgerCount()).toBe(0);
  });

  it('sends money for a void invoice to review', async () => {
    const landlord = await landlordWithAccount('0000060608');
    const { invoiceId, code } = await issuedInvoice(landlord, 1_000_000);
    invoices.get(invoiceId)!.invoiceStatus = InvoiceStatus.VOID;

    const payload = transfer(landlord.connection, 1_000_000, code);
    expect(await post(payload)).toBe(200);
    expect(await receiptOf(payload.id)).toMatchObject({
      status: MoneyReceiptStatus.NEEDS_REVIEW,
      reviewReason: MoneyReceiptReviewReason.INVOICE_VOID,
    });
    expect(await ledgerCount()).toBe(0);
  });

  it('holds money that arrives while the cancellation is reserved', async () => {
    const landlord = await landlordWithAccount('0000060609');
    const { invoiceId, code } = await issuedInvoice(landlord, 1_000_000);
    await unitOfWork.run(async (context) => {
      const lock = await locks.getOrCreateForUpdate(
        invoiceId,
        landlord.id,
        context,
      );
      lock.reserveVoid(generateUuid(), 0);
      await locks.save(lock, context);
    });

    const payload = transfer(landlord.connection, 1_000_000, code);
    expect(await post(payload)).toBe(200);
    expect(await receiptOf(payload.id)).toMatchObject({
      status: MoneyReceiptStatus.NEEDS_REVIEW,
      reviewReason: MoneyReceiptReviewReason.INVOICE_CLOSING,
      candidateInvoiceId: invoiceId,
    });
    expect((await summary(invoiceId, landlord.id)).collectedAmount).toBe(0);
  });

  it('returns 5xx while Tenancy is down and allocates on the retry', async () => {
    const landlord = await landlordWithAccount('0000060610');
    const { invoiceId, code } = await issuedInvoice(landlord, 1_000_000);
    const payload = transfer(landlord.connection, 1_000_000, code);

    tenancyDown = true;
    expect(await post(payload)).toBe(500);
    expect((await receiptOf(payload.id))?.isAwaitingMatch()).toBe(true);
    expect(await ledgerCount()).toBe(0);

    tenancyDown = false;
    expect(await post(payload)).toBe(200);
    expect(await receiptOf(payload.id)).toMatchObject({
      status: MoneyReceiptStatus.ALLOCATED,
    });
    expect((await summary(invoiceId, landlord.id)).collectedAmount).toBe(
      1_000_000,
    );
  });
  it.each([true, false])(
    'notifies held receipts only when cancellation releases them (succeeded=%s)',
    async (succeeded) => {
      const landlord = await landlordWithAccount('0000060611');
      const { invoiceId, code } = await issuedInvoice(landlord, 1000000);
      const cancellationId = generateUuid();
      await unitOfWork.run(async (context) => {
        const lock = await locks.getOrCreateForUpdate(
          invoiceId,
          landlord.id,
          context,
        );
        lock.reserveVoid(cancellationId, 0);
        await locks.save(lock, context);
      });
      expect(await post(transfer(landlord.connection, 500000, code))).toBe(200);
      expect(await database.getRepository(OutboxTypeormEntity).count()).toBe(0);
      const complete = app.get(InvoiceVoidCompleteCommandHandler);
      const command = new InvoiceVoidCompleteCommand(
        invoiceId,
        cancellationId,
        succeeded,
      );
      await complete.execute(command);
      await complete.execute(command);
      expect(await database.getRepository(OutboxTypeormEntity).count()).toBe(
        succeeded ? 0 : 1,
      );
    },
  );
});
