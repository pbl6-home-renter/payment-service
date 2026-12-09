import { DataSource } from 'typeorm';
import { generateUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { typeOrmBaseOptions } from 'shared/infrastructure/database/typeorm-base-options';
import { ManualReceiptRecordCommandHandler } from 'modules/invoice-collection/application/commands/manual-receipt-record/manual-receipt-record.command.handler';
import { ManualReceiptRecordCommand } from 'modules/invoice-collection/application/commands/manual-receipt-record/manual-receipt-record.command';
import { ReceiptAllocateCommandHandler } from 'modules/invoice-collection/application/commands/receipt-allocate/receipt-allocate.command.handler';
import { ReceiptAllocateCommand } from 'modules/invoice-collection/application/commands/receipt-allocate/receipt-allocate.command';
import { PaymentNotificationOutboxAdapter } from 'modules/invoice-collection/infrastructure/messaging/payment-notification-outbox.adapter';
import { PaymentReceivedNotificationRequestedEvent } from 'modules/invoice-collection/domain/events/payment-received-notification-requested.event';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { MoneyReceiptMethod } from 'modules/money-receipt/domain/enums/money-receipt-method.enum';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import { TypeOrmMoneyReceiptRepository } from 'modules/money-receipt/infrastructure/persistence/money-receipt.repository';
import { MoneyReceiptTypeormEntity } from 'modules/money-receipt/infrastructure/persistence/money-receipt.typeorm-entity';
import { TypeOrmLedgerEntryRepository } from 'modules/receipt-ledger/infrastructure/persistence/ledger-entry.repository';
import { LedgerEntryTypeormEntity } from 'modules/receipt-ledger/infrastructure/persistence/ledger-entry.typeorm-entity';
import { TypeOrmInvoiceCollectionLockRepository } from 'modules/receipt-ledger/infrastructure/persistence/invoice-collection-lock.repository';
import { InvoiceCollectionLockTypeormEntity } from 'modules/receipt-ledger/infrastructure/persistence/invoice-collection-lock.typeorm-entity';
import { TypeOrmOutboxRepository } from 'modules/outbox/infrastructure/persistence/outbox.repository';
import { OutboxTypeormEntity } from 'modules/outbox/infrastructure/persistence/outbox.typeorm-entity';
import { OutboxRelayHandler } from 'modules/outbox/application/outbox-relay/outbox-relay.handler';
import { OutboxStatus } from 'modules/outbox/domain/enums/outbox-status.enum';
import type { IntegrationEvent } from 'shared/application/messaging/integration-event';
import type { OutboxConfig } from 'shared/application/messaging/outbox.config';

jest.setTimeout(20_000);

// Uses only a disposable database. No RabbitMQ or deployed services required.
describe('P14-08b transactional payment notifications (PostgreSQL)', () => {
  let database: DataSource;
  let receipts: TypeOrmMoneyReceiptRepository;
  let ledger: TypeOrmLedgerEntryRepository;
  let locks: TypeOrmInvoiceCollectionLockRepository;
  let outbox: TypeOrmOutboxRepository;
  let notifications: PaymentNotificationOutboxAdapter;
  let uow: TypeOrmUnitOfWork;
  let invoice: InvoiceContext;
  const reader = { get: async () => invoice };
  const actor = () => ({
    id: invoice.landlordId,
    role: UserRole.LANDLORD,
    status: UserStatus.ACTIVE,
  });

  beforeAll(async () => {
    const url = process.env.P14_NOTIFICATION_TEST_DATABASE_URL;
    if (!url || new URL(url).pathname !== '/p14_notifications_test') {
      throw new Error('Use a disposable p14_notifications_test database');
    }
    database = await new DataSource({
      ...typeOrmBaseOptions,
      url,
      migrationsRun: true,
    }).initialize();
    receipts = new TypeOrmMoneyReceiptRepository(
      database.getRepository(MoneyReceiptTypeormEntity),
    );
    ledger = new TypeOrmLedgerEntryRepository(
      database.getRepository(LedgerEntryTypeormEntity),
    );
    locks = new TypeOrmInvoiceCollectionLockRepository(
      database.getRepository(InvoiceCollectionLockTypeormEntity),
    );
    outbox = new TypeOrmOutboxRepository(
      database.getRepository(OutboxTypeormEntity),
    );
    notifications = new PaymentNotificationOutboxAdapter(outbox);
    uow = new TypeOrmUnitOfWork(database);
  });
  afterAll(async () => {
    await database?.destroy();
  });
  beforeEach(async () => {
    await database.query(
      'TRUNCATE outbox_messages, receipt_ledger_entries, money_receipts, invoice_collection_locks CASCADE',
    );
    invoice = {
      invoiceId: generateUuid(),
      landlordId: generateUuid(),
      tenantIds: [generateUuid()],
      totalAmount: 3000000,
      invoiceStatus: InvoiceStatus.ISSUED,
    };
  });

  const command = (key = generateUuid()) =>
    new ManualReceiptRecordCommand(
      invoice.invoiceId,
      actor(),
      VndAmount.of(1250000),
      MoneyReceiptMethod.CASH,
      new Date(),
      'received',
      false,
      key,
    );
  const handler = (sink = notifications) =>
    new ManualReceiptRecordCommandHandler(
      reader,
      receipts,
      ledger,
      locks,
      uow,
      sink,
    );
  const messages = () => database.getRepository(OutboxTypeormEntity).find();

  it('commits one allowlisted event with the actual amount and both account recipients', async () => {
    invoice.tenantIds.push(invoice.tenantIds[0], invoice.landlordId);
    const receipt = await handler().execute(command());
    const [event] = await messages();
    expect(await ledger.findAllocationByReceipt(receipt.id)).not.toBeNull();
    expect(event).toMatchObject({
      aggregateId: receipt.id,
      eventType: 'notification.requested',
      routingKey: 'notification.requested',
      status: OutboxStatus.PENDING,
    });
    expect(event.payload).toEqual({
      sourceService: 'payment-service',
      recipientUserIds: [invoice.landlordId, invoice.tenantIds[0]],
      notification: {
        type: 'invoice',
        title: expect.any(String),
        body: expect.any(String),
        deepLink: '/invoices/' + invoice.invoiceId,
        data: {
          messageKey: 'payment.received',
          invoiceId: invoice.invoiceId,
          amount: '1250000',
        },
      },
    });
  });

  it.each([[], undefined, [null, '', 'not-an-account']])(
    'keeps the receipt and landlord notice when tenant accounts are %j',
    async (tenants) => {
      invoice.tenantIds = tenants as Uuid[];
      await handler().execute(command());
      expect((await messages())[0].payload.recipientUserIds).toEqual([
        invoice.landlordId,
      ]);
    },
  );

  it('deduplicates concurrent manual retries without allocating another outbox UUID', async () => {
    const input = command();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => handler().execute(input)),
    );
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(await messages()).toHaveLength(1);
    expect(await database.getRepository(LedgerEntryTypeormEntity).count()).toBe(
      1,
    );
  });

  it('rolls back ledger, receipt and outbox after an error following the outbox insert', async () => {
    const failing = new PaymentNotificationOutboxAdapter(outbox);
    jest
      .spyOn(failing, 'appendReceived')
      .mockImplementation(async (...args) => {
        await notifications.appendReceived(...args);
        // A relay on another connection cannot see an uncommitted notification.
        expect(await outbox.claimBatch(10)).toHaveLength(0);
        throw new Error('simulated commit failure');
      });
    await expect(handler(failing).execute(command())).rejects.toThrow(
      'simulated commit failure',
    );
    expect(await messages()).toHaveLength(0);
    expect(await database.getRepository(LedgerEntryTypeormEntity).count()).toBe(
      0,
    );
    expect(
      await database.getRepository(MoneyReceiptTypeormEntity).count(),
    ).toBe(0);
  });

  it('emits nothing for a rejected allocation or an idempotency conflict', async () => {
    const input = command();
    await handler().execute(input);
    const conflict = new ManualReceiptRecordCommand(
      invoice.invoiceId,
      actor(),
      VndAmount.of(9),
      MoneyReceiptMethod.CASH,
      input.occurredAt,
      'received',
      false,
      input.idempotencyKey,
    );
    await expect(handler().execute(conflict)).rejects.toThrow();
    invoice.invoiceStatus = InvoiceStatus.VOID;
    await expect(handler().execute(command())).rejects.toThrow();
    expect(await messages()).toHaveLength(1);
  });

  it('emits once when review first allocates a receipt, never while it awaits review or on replay', async () => {
    const connectionId = generateUuid();
    const { receipt } = await receipts.insertOnce(
      MoneyReceipt.recordSepay({
        providerTransactionId: 'review-1',
        providerAccountId: 'test-account',
        bankReference: 'FT-review',
        amount: VndAmount.of(500000),
        occurredAt: new Date(),
        rawPayload: { secret: 'must-not-leak' },
        landlordId: invoice.landlordId,
        receivingConnectionId: connectionId,
      }),
    );
    expect(await messages()).toHaveLength(0);
    const connections = {
      findById: async () => ({ landlordId: invoice.landlordId }),
    };
    const review = new ReceiptAllocateCommandHandler(
      receipts,
      connections as never,
      reader,
      ledger,
      locks,
      uow,
      notifications,
    );
    const input = new ReceiptAllocateCommand(
      receipt.id,
      invoice.invoiceId,
      actor(),
      'verified bank statement',
    );
    await review.execute(input);
    await expect(review.execute(input)).rejects.toThrow();
    expect(await messages()).toHaveLength(1);
    expect(JSON.stringify((await messages())[0].payload)).not.toContain(
      'must-not-leak',
    );
  });

  it('retries beyond the normal limit, keeps the same ID after a lost confirm, and eventually publishes', async () => {
    await handler().execute(command());
    const attempts: IntegrationEvent[] = [];
    let brokerDown = true;
    const publisher = {
      publishWithConfirm: async (event: IntegrationEvent) => {
        attempts.push(event);
        if (brokerDown) throw new Error('broker unavailable or confirm lost');
      },
    };
    const config: OutboxConfig = {
      relayEnabled: false,
      relayIntervalMs: 1000,
      relayBatchSize: 10,
      publishTimeoutMs: 100,
      claimTimeoutMs: 60000,
      maxAttempts: 1,
      retryBaseDelayMs: 1,
      retryMaxDelayMs: 2,
      retentionMs: 86400000,
    };
    const relay = new OutboxRelayHandler(outbox, publisher, config);
    for (let i = 0; i < 4; i++) {
      await database.query('UPDATE outbox_messages SET available_at = NOW()');
      await relay.execute();
      expect((await messages())[0].status).toBe(OutboxStatus.PENDING);
    }
    brokerDown = false;
    await database.query('UPDATE outbox_messages SET available_at = NOW()');
    await relay.execute();
    expect((await messages())[0].status).toBe(OutboxStatus.PUBLISHED);
    expect(attempts).toHaveLength(5);
    expect(new Set(attempts.map((e) => e.id)).size).toBe(1);
    await relay.execute();
    expect(attempts).toHaveLength(5);
  });

  it('normalizes duplicate UUID casing without including nil or missing accounts', () => {
    const tenant = generateUuid();
    const event = new PaymentReceivedNotificationRequestedEvent(
      generateUuid(),
      invoice.invoiceId,
      invoice.landlordId,
      [
        tenant,
        tenant.toUpperCase() as Uuid,
        '00000000-0000-0000-0000-000000000000' as Uuid,
      ],
      1,
      new Date(),
    );
    expect(event.payload.recipientUserIds).toEqual([
      invoice.landlordId,
      tenant,
    ]);
  });
});
