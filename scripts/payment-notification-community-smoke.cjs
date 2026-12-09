// Run from Payment-Service; see docs/p14-08b-verification.md for environment variables.
const path = require('node:path');
const { createRequire } = require('node:module');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const community = path.resolve(
  process.env.COMMUNITY_SERVICE_DIR ||
    path.join(__dirname, '../../community-service'),
);
const payment = path.resolve(__dirname, '..');
const databaseUrl = process.env.P14_COMMUNITY_SMOKE_DATABASE_URL;
if (
  !databaseUrl ||
  new URL(databaseUrl).pathname !== '/p14_community_notifications_test'
)
  throw new Error(
    'P14_COMMUNITY_SMOKE_DATABASE_URL must point at a disposable p14_community_notifications_test database',
  );
const rabbitUrl = process.env.P14_COMMUNITY_SMOKE_RABBITMQ_URL;
if (!rabbitUrl && !process.argv.includes('--direct'))
  throw new Error(
    'Set P14_COMMUNITY_SMOKE_RABBITMQ_URL, or use --direct to explicitly skip RabbitMQ',
  );
const req = createRequire(path.join(community, 'package.json'));
req('reflect-metadata');
req('ts-node').register({
  project: path.join(community, 'tsconfig.json'),
  transpileOnly: true,
});
req('tsconfig-paths').register({
  baseUrl: path.join(community, 'src'),
  paths: { 'shared/*': ['shared/*'], 'modules/*': ['modules/*'] },
});
const { DataSource } = req('typeorm');
const load = (p) => req(path.join(community, 'src', p));
const { NotificationRequestedSubscriber } = load(
  'modules/notification/presentation/messaging/notification-requested.subscriber.ts',
);
const { TypeOrmInboxRepository } = load(
  'modules/inbox/infrastructure/persistence/inbox.repository.ts',
);
const { InboxTypeormEntity } = load(
  'modules/inbox/infrastructure/persistence/inbox.typeorm-entity.ts',
);
const { NotificationTypeormEntity } = load(
  'modules/notification/infrastructure/persistence/notification.typeorm-entity.ts',
);
const { TypeOrmNotificationRepository } = load(
  'modules/notification/infrastructure/persistence/notification.repository.ts',
);
const { IssueNotificationRecipientsService } = load(
  'modules/notification/application/services/issue-notification-recipients.service.ts',
);
const { TypeOrmUnitOfWork } = load(
  'shared/infrastructure/database/transaction/typeorm-unit-of-work.ts',
);
const { SnakeNamingStrategy } = load(
  'shared/infrastructure/database/snake-naming.strategy.ts',
);
const { PaymentReceivedNotificationRequestedEvent } = req(
  path.join(
    payment,
    'src/modules/invoice-collection/domain/events/payment-received-notification-requested.event.ts',
  ),
);
const { OutboxMessage } = req(
  path.join(
    payment,
    'src/modules/outbox/domain/entities/outbox-message.entity.ts',
  ),
);
const { randomUUID } = require('node:crypto');
(async () => {
  const db = await new DataSource({
    type: 'postgres',
    url: databaseUrl,
    entities: [InboxTypeormEntity, NotificationTypeormEntity],
    synchronize: true,
    namingStrategy: new SnakeNamingStrategy(),
  }).initialize();
  try {
    const delivered = [];
    const subscriber = new NotificationRequestedSubscriber(
      new TypeOrmInboxRepository(db.getRepository(InboxTypeormEntity)),
      new TypeOrmNotificationRepository(
        db.getRepository(NotificationTypeormEntity),
      ),
      new TypeOrmUnitOfWork(db),
      { deliver: async (ns) => delivered.push(...ns) },
      new IssueNotificationRecipientsService({}),
    );
    const landlord = randomUUID(),
      tenant = randomUUID(),
      invoiceId = randomUUID();
    const message = OutboxMessage.fromDomainEvent(
      new PaymentReceivedNotificationRequestedEvent(
        randomUUID(),
        invoiceId,
        landlord,
        [tenant, tenant],
        1250000,
        new Date(),
      ),
    );
    const event = {
      id: message.id,
      eventType: message.eventType,
      routingKey: message.routingKey,
      aggregateType: message.aggregateType,
      aggregateId: message.aggregateId,
      payload: message.payload,
      occurredAt: message.createdAt.toISOString(),
    };
    if (rabbitUrl) {
      const amqp = req('amqplib');
      const connection = await amqp.connect(rabbitUrl, { timeout: 5000 });
      try {
        const channel = await connection.createConfirmChannel();
        const exchange = 'p14-08b.smoke.' + randomUUID();
        await channel.assertExchange(exchange, 'topic', {
          durable: false,
          autoDelete: true,
        });
        try {
          const { queue } = await channel.assertQueue('', { exclusive: true });
          await channel.bindQueue(queue, exchange, event.routingKey);
          for (let i = 0; i < 4; i++)
            channel.publish(
              exchange,
              event.routingKey,
              Buffer.from(JSON.stringify(event)),
              {
                messageId: event.id,
                contentType: 'application/json',
                persistent: true,
              },
            );
          await channel.waitForConfirms();
          for (let i = 0; i < 4; i++) {
            const message = await channel.get(queue);
            assert.ok(message, 'Expected RabbitMQ delivery');
            await subscriber.handle(JSON.parse(message.content.toString()));
            channel.ack(message);
          }
        } finally {
          await channel.deleteExchange(exchange);
          await channel.close();
        }
      } finally {
        await connection.close();
      }
    } else {
      await subscriber.handle(event);
      await subscriber.handle(event);
      await Promise.all([subscriber.handle(event), subscriber.handle(event)]);
    }
    const rows = await db
      .getRepository(NotificationTypeormEntity)
      .find({ where: { eventId: message.id } });
    assert.equal(rows.length, 2);
    assert.deepEqual(
      new Set(rows.map((r) => r.recipientUserId)),
      new Set([landlord, tenant]),
    );
    assert.equal(
      await db
        .getRepository(InboxTypeormEntity)
        .count({ where: { messageId: message.id } }),
      1,
    );
    assert.equal(delivered.length, 2);
    for (const row of rows) {
      assert.equal(row.data.messageKey, 'payment.received');
      assert.equal(row.data.amount, '1250000');
      assert.equal(row.deepLink, '/invoices/' + invoiceId);
    }
    const result = {
      status: 'passed',
      transport: rabbitUrl
        ? 'RabbitMQ confirms and actual Community subscriber'
        : 'direct invocation of actual Community subscriber; RabbitMQ skipped',
      deliveries: 4,
      inboxRows: 1,
      notifications: 2,
      recipients: 2,
      contract: 'payment.received / invoice / amount string / deepLink',
    };
    if (process.env.P14_COMMUNITY_SMOKE_RESULT_PATH)
      fs.writeFileSync(
        process.env.P14_COMMUNITY_SMOKE_RESULT_PATH,
        JSON.stringify(result, null, 2),
      );
    console.log(result);
  } finally {
    await db.destroy();
  }
})().catch(() => {
  console.error(
    'Community smoke failed; check the disposable database and broker connectivity.',
  );
  process.exitCode = 1;
});
