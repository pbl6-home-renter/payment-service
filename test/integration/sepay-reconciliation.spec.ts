import { OutboxModule } from 'modules/outbox/outbox.module';
import { OutboxTestModule } from '../support/outbox-test.module';
import { createHmac } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { type INestApplication, Module } from '@nestjs/common';
import { CommandBus, CqrsModule } from '@nestjs/cqrs';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { DataSource } from 'typeorm';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { generateUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { typeOrmBaseOptions } from 'shared/infrastructure/database/typeorm-base-options';
import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { DependencyUnavailableException } from 'modules/invoice-context/domain/exceptions/dependency-unavailable.exception';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import { MoneyReceiptStatus } from 'modules/money-receipt/domain/enums/money-receipt-status.enum';
import type { MoneyReceiptRepository } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { MoneyReceiptTypeormEntity } from 'modules/money-receipt/infrastructure/persistence/money-receipt.typeorm-entity';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import { PaymentQrIssuance } from 'modules/payment-reference/domain/entities/payment-qr-issuance.entity';
import { PaymentReference } from 'modules/payment-reference/domain/entities/payment-reference.entity';
import type { PaymentQrIssuanceRepository } from 'modules/payment-reference/domain/repositories/payment-qr-issuance.repository';
import type { PaymentReferenceRepository } from 'modules/payment-reference/domain/repositories/payment-reference.repository';
import { VndAmount } from 'modules/payment-reference/domain/value-objects/vnd-amount.vo';
import { PAYMENT_REFERENCE_DI_TOKEN } from 'modules/payment-reference/payment-reference.di-token';
import { LedgerEntryTypeormEntity } from 'modules/receipt-ledger/infrastructure/persistence/ledger-entry.typeorm-entity';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import { ReceivingConnection } from 'modules/receiving-connection/domain/entities/receiving-connection.entity';
import { PaymentEnvironment } from 'modules/receiving-connection/domain/enums/payment-environment.enum';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';
import { RECEIVING_CONNECTION_DI_TOKEN } from 'modules/receiving-connection/receiving-connection.di-token';
import { SepayTransactionsReconcileCommand } from 'modules/sepay-reconciliation/application/commands/sepay-transactions-reconcile/sepay-transactions-reconcile.command';
import type { SepayTransactionsReconcileResult } from 'modules/sepay-reconciliation/application/commands/sepay-transactions-reconcile/sepay-transactions-reconcile.result';
import type { SepayReconciliationCheckpointPort } from 'modules/sepay-reconciliation/application/ports/sepay-reconciliation-checkpoint.port';
import type { SepayReconciliationAccountQueryPort } from 'modules/sepay-reconciliation/application/ports/sepay-reconciliation-account-query.port';
import { SEPAY_RECONCILIATION_DI_TOKEN } from 'modules/sepay-reconciliation/sepay-reconciliation.di-token';
import { SepayReconciliationModule } from 'modules/sepay-reconciliation/sepay-reconciliation.module';
import {
  formatSepayTransactionTime,
  parseSepayTransactionTime,
} from 'modules/sepay-webhook/application/services/sepay-transaction-time';
import { SEPAY_WEBHOOK_PATH } from 'modules/sepay-webhook/presentation/http/constants/sepay-webhook.constants';
import { sepayWebhookRawBody } from 'modules/sepay-webhook/presentation/http/middleware/sepay-webhook-raw-body.middleware';

@Module({})
class ReconciliationTestInfrastructureModule {}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const secret = 'sepay-reconciliation-test-secret';
const path = '/api/v1/' + SEPAY_WEBHOOK_PATH;
const token = 'sandbox-fixture';
const now = Math.floor(Date.now() / 1_000) * 1_000;
const recent = new Date(now - 3 * MINUTE_MS);
const principal = generateUuid();
const amount = 150_000;

function transfer(
  account: ReceivingConnection,
  code?: string,
  occurredAt = recent,
) {
  return {
    id: generateUuid(),
    bank_account_id: account.providerAccountId,
    account_number: account.bankAccount.accountNumber,
    bank_brand_name: 'MBBank',
    transfer_type: 'in',
    amount_in: amount,
    transaction_date: formatSepayTransactionTime(occurredAt),
    reference_number: 'SB' + generateUuid(),
    transaction_content: code ?? 'unknown transfer',
    code,
  };
}

type Transfer = ReturnType<typeof transfer>;
type Page = { data: Transfer[]; total: number };

// P14_RECONCILIATION_TEST_DATABASE_URL=postgres://.../p14_sepay_reconciliation_test npm test -- --runInBand --roots test/integration --runTestsByPath test/integration/sepay-reconciliation.spec.ts
jest.setTimeout(30_000);

describe('P14-08a SePay reconciliation (PostgreSQL)', () => {
  let app: INestApplication;
  let database: DataSource;
  let commands: CommandBus;
  let checkpoints: SepayReconciliationCheckpointPort;
  let connections: ReceivingConnectionRepository;
  let receipts: MoneyReceiptRepository;
  let references: PaymentReferenceRepository;
  let issuances: PaymentQrIssuanceRepository;
  let ledger: LedgerEntryRepository;
  let account: ReceivingConnection;
  let providerAccountId: Uuid;
  let sourceRows: Transfer[];
  let invoiceFailure: Uuid | undefined;
  let transportFailure: number | 'timeout' | undefined;
  let transportFailurePage: number | undefined;
  let pageOverride: ((page: number) => Promise<Page>) | undefined;
  const invoices = new Map<Uuid, InvoiceContext>();
  const calls: Array<{ from: string; through: string; page: number }> = [];

  beforeAll(async () => {
    const databaseUrl = process.env.P14_RECONCILIATION_TEST_DATABASE_URL;
    if (
      !databaseUrl ||
      new URL(databaseUrl).pathname !== '/p14_sepay_reconciliation_test'
    ) {
      throw new Error(
        'Use a disposable p14_sepay_reconciliation_test database',
      );
    }

    const http = axios.create({
      adapter: async (config) => {
        expect(config.url).toBe('/v2/transactions');
        expect(config.headers.Authorization).toBe('Bearer ' + token);
        expect(config.params).toMatchObject({
          bank_account_id: account.providerAccountId,
          transfer_type: 'in',
          transaction_date_sort: 'asc',
          per_page: 100,
        });
        const from: string = config.params.transaction_date_from;
        const through: string = config.params.transaction_date_to;
        const page: number = config.params.page;
        calls.push({ from, through, page });
        if (
          transportFailure &&
          (transportFailurePage === undefined || transportFailurePage === page)
        ) {
          throw transportError(config, transportFailure);
        }
        const rows = sourceRows.filter(
          (row) =>
            row.transaction_date >= from && row.transaction_date <= through,
        );
        const { data, total } = pageOverride
          ? await pageOverride(page)
          : {
              data: rows.slice((page - 1) * 100, page * 100),
              total: rows.length,
            };
        const lastPage = Math.max(1, Math.ceil(total / 100));
        return {
          config,
          status: 200,
          statusText: 'OK',
          headers: {},
          data: {
            status: 'success',
            data,
            meta: {
              pagination: {
                current_page: page,
                last_page: lastPage,
                total,
                has_more: page < lastPage,
              },
            },
          },
        };
      },
    });
    const fixture = await Test.createTestingModule({
      imports: [
        CqrsModule.forRoot(),
        TypeOrmModule.forRoot({
          ...typeOrmBaseOptions,
          url: databaseUrl,
          migrationsRun: true,
        }),
        SepayReconciliationModule,
        {
          module: ReconciliationTestInfrastructureModule,
          global: true,
          providers: [
            {
              provide: ApiConfigService,
              useValue: {
                sepayWebhookSecret: secret,
                sepay: {
                  apiBaseUrl: 'https://userapi-sandbox.sepay.vn',
                  apiToken: token,
                  timeoutMs: 50,
                  maxRetries: 2,
                  retryDelayMs: 0,
                  maxRetryAfterMs: 10,
                },
              },
            },
            { provide: UNIT_OF_WORK_DI_TOKEN, useClass: TypeOrmUnitOfWork },
          ],
          exports: [ApiConfigService, UNIT_OF_WORK_DI_TOKEN],
        },
      ],
    })
      .overrideProvider(SEPAY_RECONCILIATION_DI_TOKEN.HTTP)
      .useValue(http)
      .overrideProvider(INVOICE_CONTEXT_DI_TOKEN.READER)
      .useValue({
        get: async (invoiceId: Uuid, actorId: Uuid) => {
          if (invoiceFailure === invoiceId)
            throw new DependencyUnavailableException();
          const invoice = invoices.get(invoiceId);
          if (invoice?.landlordId !== actorId)
            throw new InvoiceNotFoundException();
          return invoice;
        },
      })
      .overrideModule(OutboxModule)
      .useModule(OutboxTestModule)
      .compile();
    app = fixture.createNestApplication({ bodyParser: false, logger: false });
    app.setGlobalPrefix('api/v1');
    app.use(path, sepayWebhookRawBody);
    await app.listen(0, '127.0.0.1');
    database = app.get(DataSource);
    commands = app.get(CommandBus);
    checkpoints = app.get(SEPAY_RECONCILIATION_DI_TOKEN.CHECKPOINTS);
    connections = app.get(RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY);
    receipts = app.get(MONEY_RECEIPT_DI_TOKEN.REPOSITORY);
    references = app.get(PAYMENT_REFERENCE_DI_TOKEN.REFERENCE_REPOSITORY);
    issuances = app.get(PAYMENT_REFERENCE_DI_TOKEN.QR_ISSUANCE_REPOSITORY);
    ledger = app.get(RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY);
  });

  beforeEach(async () => {
    await database.query(`TRUNCATE sepay_reconciliation_checkpoints, money_receipt_sepay_identities,
      receipt_ledger_entries, invoice_collection_locks, money_receipts, payment_qr_issuances,
      payment_references, receiving_connections`);
    sourceRows = [];
    invoices.clear();
    calls.length = 0;
    invoiceFailure = undefined;
    transportFailure = undefined;
    transportFailurePage = undefined;
    pageOverride = undefined;
    providerAccountId = generateUuid();
    account = ReceivingConnection.createVerified({
      landlordId: principal,
      environment: PaymentEnvironment.SANDBOX,
      providerAccountId,
      bankAccount: BankAccount.create({
        bankCode: 'MB',
        accountNumber: '0000001234',
        accountName: 'Test fixture',
      }),
    });
    await connections.save(account);
    await database.query(
      'UPDATE receiving_connections SET created_at = $1 WHERE id = $2',
      [new Date(now - 5 * MINUTE_MS), account.id],
    );
    account = (await connections.findById(account.id))!;
  });

  afterAll(async () => app?.close());

  async function issue() {
    const invoiceId = generateUuid();
    invoices.set(invoiceId, {
      invoiceId,
      landlordId: principal,
      totalAmount: 3_000_000,
      invoiceStatus: InvoiceStatus.ISSUED,
      tenantIds: [],
    });
    const reference = await references.insertIfAbsent(
      PaymentReference.create({ invoiceId, landlordId: principal }),
    );
    await issuances.save(
      PaymentQrIssuance.create({
        paymentReferenceId: reference.id,
        receivingConnectionId: account.id,
        amount: VndAmount.of(3_000_000),
        issuedByUserId: principal,
      }),
    );
    return { invoiceId, code: reference.code.value };
  }

  const periodic = () =>
    commands.execute<
      SepayTransactionsReconcileCommand,
      SepayTransactionsReconcileResult
    >(new SepayTransactionsReconcileCommand());
  const backfill = (
    from = new Date(now - 10 * MINUTE_MS),
    through = new Date(now - MINUTE_MS),
  ) =>
    commands.execute(
      new SepayTransactionsReconcileCommand({
        providerAccountId,
        from,
        through,
      }),
    );
  const checkpoint = () => checkpoints.read(providerAccountId);
  const receiptCount = () =>
    database.getRepository(MoneyReceiptTypeormEntity).count();
  const ledgerCount = () =>
    database.getRepository(LedgerEntryTypeormEntity).count();

  async function webhook(
    row: Transfer,
    webhookId: number,
    referenceCode: string | null = row.reference_number,
  ) {
    const timestamp = String(Math.floor(Date.now() / 1_000));
    const body = JSON.stringify({
      id: webhookId,
      gateway: 'MBBank',
      accountNumber: row.account_number,
      transferType: 'in',
      transferAmount: row.amount_in,
      transactionDate: row.transaction_date,
      referenceCode: referenceCode ?? undefined,
      code: row.code,
      content: row.transaction_content,
    });
    const signature = createHmac('sha256', secret)
      .update(timestamp + '.' + body)
      .digest('hex');
    const response = await fetch((await app.getUrl()) + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-sepay-timestamp': timestamp,
        'x-sepay-signature': 'sha256=' + signature,
      },
      body,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
  }

  it('recovers a missed webhook and allocates two different transfers of the same amount', async () => {
    const invoice = await issue();
    sourceRows = [
      transfer(account, invoice.code),
      transfer(account, invoice.code),
    ];
    expect(await periodic()).toEqual({
      scannedAccounts: 1,
      failedAccounts: 0,
      failures: [],
    });
    expect(await receiptCount()).toBe(2);
    expect(await ledgerCount()).toBe(2);
    expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(
      2 * amount,
    );
    expect(await checkpoint()).toBeInstanceOf(Date);
    await backfill();
    expect(await receiptCount()).toBe(2);
    expect(await ledgerCount()).toBe(2);
  });

  it.each(['webhook', 'api-v2'])(
    'keeps both IDs and one allocation when %s arrives first',
    async (first) => {
      const invoice = await issue();
      const row = transfer(account, invoice.code);
      const webhookId = 812;
      sourceRows = [row];
      if (first === 'webhook') {
        await webhook(row, webhookId);
        await periodic();
      } else {
        await periodic();
        await webhook(row, webhookId);
      }
      const apiReceipt = await receipts.findByProviderTransactionId(row.id);
      expect(apiReceipt?.id).toBe(
        (await receipts.findByProviderTransactionId(String(webhookId)))?.id,
      );
      expect(apiReceipt?.status).toBe(MoneyReceiptStatus.ALLOCATED);
      await webhook(row, webhookId, null);
      expect(await receiptCount()).toBe(1);
      expect(await ledgerCount()).toBe(1);
      expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(
        amount,
      );
    },
  );

  it('commits one receipt and one allocation when webhook and API v2 reach the same source key concurrently', async () => {
    const invoice = await issue();
    const row = transfer(account, invoice.code);
    const webhookId = 813;
    sourceRows = [row];

    let arrived = 0;
    let release!: () => void;
    const bothReady = new Promise<void>((resolve) => {
      release = resolve;
    });
    const insertOnce = receipts.insertOnce.bind(receipts);
    const insertion = jest
      .spyOn(receipts, 'insertOnce')
      .mockImplementation(async (...args) => {
        if (++arrived === 2) release();
        await bothReady;
        return insertOnce(...args);
      });
    try {
      const [result] = await Promise.all([periodic(), webhook(row, webhookId)]);
      expect(result).toEqual({
        scannedAccounts: 1,
        failedAccounts: 0,
        failures: [],
      });
      expect(insertion).toHaveBeenCalledTimes(2);
    } finally {
      insertion.mockRestore();
    }

    const apiReceipt = await receipts.findByProviderTransactionId(row.id);
    const webhookReceipt = await receipts.findByProviderTransactionId(
      String(webhookId),
    );
    expect(apiReceipt?.id).toBe(webhookReceipt?.id);
    expect(apiReceipt?.status).toBe(MoneyReceiptStatus.ALLOCATED);
    expect(await receiptCount()).toBe(1);
    expect(await ledgerCount()).toBe(1);
    expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(amount);
    expect(await checkpoint()).toBeInstanceOf(Date);
  });

  it('runs two workers without duplicating money and refuses stale checkpoint writes', async () => {
    const invoice = await issue();
    sourceRows = [transfer(account, invoice.code)];
    let started = 0;
    let release!: () => void;
    const both = new Promise<void>((resolve) => {
      release = resolve;
    });
    pageOverride = async () => {
      if (++started === 2) release();
      await both;
      return { data: sourceRows, total: 1 };
    };
    const results = await Promise.all([periodic(), periodic()]);
    expect(results).toEqual([
      { scannedAccounts: 1, failedAccounts: 0, failures: [] },
      { scannedAccounts: 1, failedAccounts: 0, failures: [] },
    ]);
    const saved = await checkpoint();
    expect(saved).toBeInstanceOf(Date);
    await checkpoints.advance(providerAccountId, null, new Date(now - DAY_MS));
    await checkpoints.advance(
      providerAccountId,
      recent,
      new Date(now + MINUTE_MS),
    );
    expect(await checkpoint()).toEqual(saved);
    expect(await receiptCount()).toBe(1);
    expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(amount);
  });

  it('keeps the newer worker checkpoint when the older window finishes last', async () => {
    const invoice = await issue();
    const early = transfer(account, invoice.code);
    const previous = new Date(now - 4 * MINUTE_MS);
    await checkpoints.advance(providerAccountId, null, previous);

    let started!: () => void;
    let resume!: () => void;
    const slowStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const resumeSlow = new Promise<void>((resolve) => {
      resume = resolve;
    });
    let late: Transfer | undefined;
    pageOverride = async () => {
      if (!late) {
        started();
        await resumeSlow;
        return { data: [early], total: 1 };
      }
      return { data: [early, late], total: 2 };
    };

    const slow = periodic();
    await slowStarted;
    let newerCheckpoint: Date | null = null;
    try {
      const oldBound = parseSepayTransactionTime(calls[0].through)!;
      late = transfer(
        account,
        invoice.code,
        new Date(oldBound.getTime() + 1_000),
      );
      await delay(1_100);
      expect(await periodic()).toEqual({
        scannedAccounts: 1,
        failedAccounts: 0,
        failures: [],
      });
      newerCheckpoint = await checkpoint();
      expect(newerCheckpoint!.getTime()).toBeGreaterThan(oldBound.getTime());
      expect(await ledgerCount()).toBe(2);
    } finally {
      resume();
      await slow;
    }
    expect(await slow).toEqual({
      scannedAccounts: 1,
      failedAccounts: 0,
      failures: [],
    });
    expect(await checkpoint()).toEqual(newerCheckpoint);
    expect(await receiptCount()).toBe(2);
    expect(await ledgerCount()).toBe(2);
    expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(
      2 * amount,
    );
  });

  it('retries an incomplete pagination scan after a repeated page without recounting it', async () => {
    const invoice = await issue();
    const first = transfer(account, invoice.code);
    const last = transfer(account, invoice.code);
    const outgoing = Array.from({ length: 99 }, () => ({
      ...transfer(account),
      transfer_type: 'out',
    }));
    pageOverride = async (page) => ({
      data: page === 1 ? [first, ...outgoing] : [first],
      total: 101,
    });
    expect((await periodic()).failedAccounts).toBe(1);
    expect(await checkpoint()).toBeNull();
    expect(await receiptCount()).toBe(1);
    pageOverride = async (page) => ({
      data: page === 1 ? [first, ...outgoing] : [last],
      total: 101,
    });
    expect((await periodic()).failedAccounts).toBe(0);
    expect(await checkpoint()).toBeInstanceOf(Date);
    expect(await receiptCount()).toBe(2);
    expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(
      2 * amount,
    );
  });

  it('retains the previous checkpoint on a matcher failure and retries the unallocated receipt', async () => {
    const first = await issue();
    const second = await issue();
    sourceRows = [
      transfer(account, first.code),
      transfer(account, second.code),
    ];
    const previous = new Date(now - 4 * MINUTE_MS);
    await checkpoints.advance(providerAccountId, null, previous);
    invoiceFailure = second.invoiceId;
    expect((await periodic()).failedAccounts).toBe(1);
    expect(await checkpoint()).toEqual(previous);
    expect(await receiptCount()).toBe(2);
    expect(await ledgerCount()).toBe(1);
    invoiceFailure = undefined;
    expect((await periodic()).failedAccounts).toBe(0);
    expect((await checkpoint())!.getTime()).toBeGreaterThan(previous.getTime());
    expect(await ledger.sumEffectiveByInvoice(second.invoiceId)).toBe(amount);
    expect(await receiptCount()).toBe(2);
    expect(await ledgerCount()).toBe(2);
  });

  it('replays page one after page two exhausts its retries, without recounting committed money', async () => {
    const invoice = await issue();
    const first = transfer(account, invoice.code);
    const second = transfer(account, invoice.code);
    sourceRows = [
      first,
      ...Array.from({ length: 99 }, () => ({
        ...transfer(account),
        transfer_type: 'out',
      })),
      second,
    ];
    const previous = new Date(now - 4 * MINUTE_MS);
    await checkpoints.advance(providerAccountId, null, previous);
    transportFailure = 503;
    transportFailurePage = 2;

    expect((await periodic()).failedAccounts).toBe(1);
    expect(calls.map(({ page }) => page)).toEqual([1, 2, 2, 2]);
    expect(await checkpoint()).toEqual(previous);
    expect(await receiptCount()).toBe(1);
    expect(await ledgerCount()).toBe(1);
    expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(amount);

    transportFailure = undefined;
    expect((await periodic()).failedAccounts).toBe(0);
    expect(calls.slice(4).map(({ page }) => page)).toEqual([1, 2]);
    expect((await checkpoint())!.getTime()).toBeGreaterThan(previous.getTime());
    expect(await receiptCount()).toBe(2);
    expect(await ledgerCount()).toBe(2);
    expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(
      2 * amount,
    );
  });

  it.each([429, 503, 'timeout'] as const)(
    'keeps the checkpoint after bounded retries for %s',
    async (failure) => {
      const previous = new Date(now - 4 * MINUTE_MS);
      await checkpoints.advance(providerAccountId, null, previous);
      transportFailure = failure;
      expect((await periodic()).failedAccounts).toBe(1);
      expect(calls).toHaveLength(3);
      expect(await checkpoint()).toEqual(previous);
      expect(await receiptCount()).toBe(0);
      transportFailure = undefined;
      expect((await periodic()).failedAccounts).toBe(0);
      expect((await checkpoint())!.getTime()).toBeGreaterThan(
        previous.getTime(),
      );
    },
  );

  it('includes the scan boundary and quarantines missing references and mismatched accounts', async () => {
    const invoice = await issue();
    const atBoundary = new Date(now - 10 * MINUTE_MS);
    const match = transfer(account, invoice.code, atBoundary);
    const noReference = {
      ...transfer(account, invoice.code),
      reference_number: '',
    };
    const wrongAccount = {
      ...transfer(account, invoice.code),
      bank_account_id: generateUuid(),
    };
    const wrongNumber = {
      ...transfer(account, invoice.code),
      account_number: '0000004321',
    };
    sourceRows = [match, noReference, wrongAccount, wrongNumber];
    await backfill(atBoundary, recent);
    expect(calls[0]).toMatchObject({
      from: formatSepayTransactionTime(atBoundary),
      through: formatSepayTransactionTime(recent),
    });
    expect(await receiptCount()).toBe(4);
    expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(amount);
    for (const item of [noReference, wrongAccount, wrongNumber]) {
      expect(await receipts.findByProviderTransactionId(item.id)).toMatchObject(
        {
          status: MoneyReceiptStatus.QUARANTINED,
          landlordId: null,
        },
      );
    }
  });

  it.each([1, 31])(
    'applies D111 to an account replaced %d days ago',
    async (days) => {
      const invoice = await issue();
      account.markReplaced(new Date(now - days * DAY_MS));
      await connections.save(account);
      sourceRows = [transfer(account, invoice.code)];
      expect((await periodic()).scannedAccounts).toBe(days === 1 ? 1 : 0);
      expect(await ledgerCount()).toBe(days === 1 ? 1 : 0);
      if (days === 31) {
        expect(calls).toHaveLength(0);
        await expect(backfill()).rejects.toThrow('eligible sandbox account');
      }
    },
  );

  it('stops before the next page when monitoring expires during reconciliation', async () => {
    const invoice = await issue();
    account.markReplaced(new Date(now - DAY_MS));
    await connections.save(account);
    sourceRows = [
      transfer(account, invoice.code),
      ...Array.from({ length: 99 }, () => ({
        ...transfer(account),
        transfer_type: 'out',
      })),
      transfer(account, invoice.code),
    ];
    const accounts = app.get<SepayReconciliationAccountQueryPort>(
      SEPAY_RECONCILIATION_DI_TOKEN.ACCOUNTS,
    );
    const findEligible = accounts.findEligible.bind(accounts);
    let pageChecks = 0;
    const lookup = jest
      .spyOn(accounts, 'findEligible')
      .mockImplementation(async (time, providerAccountId) => {
        if (providerAccountId && ++pageChecks === 2) {
          await database.query(
            'UPDATE receiving_connections SET monitor_until = $1 WHERE id = $2',
            [recent, account.id],
          );
        }
        return findEligible(time, providerAccountId);
      });
    try {
      expect(await periodic()).toMatchObject({
        scannedAccounts: 1,
        failedAccounts: 1,
      });
    } finally {
      lookup.mockRestore();
    }
    expect(calls.map(({ page }) => page)).toEqual([1]);
    expect(await checkpoint()).toBeNull();
    expect(await receiptCount()).toBe(1);
    expect(await ledgerCount()).toBe(1);
    expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(amount);
  });

  it('backfills a long outage in bounded windows without changing the periodic checkpoint', async () => {
    const invoice = await issue();
    const previous = new Date(now - MINUTE_MS);
    const outageStart = new Date(now - 5 * DAY_MS);
    await checkpoints.advance(providerAccountId, null, previous);
    const old = transfer(account, invoice.code, new Date(now - 4 * DAY_MS));
    sourceRows = [old];
    await backfill(outageStart, previous);
    await backfill(outageStart, previous);
    expect(calls).toHaveLength(10);
    expect(await checkpoint()).toEqual(previous);
    expect(await receiptCount()).toBe(1);
    expect(await ledger.sumEffectiveByInvoice(invoice.invoiceId)).toBe(amount);
  });
});

function transportError(
  config: InternalAxiosRequestConfig,
  failure: number | 'timeout',
) {
  if (failure === 'timeout')
    return new AxiosError('Timeout fixture', 'ECONNABORTED', config);
  return new AxiosError(
    'HTTP failure fixture',
    'ERR_BAD_RESPONSE',
    config,
    undefined,
    {
      config,
      status: failure,
      statusText: 'Fixture',
      data: {},
      headers: failure === 429 ? { 'retry-after': '0' } : {},
    },
  );
}
