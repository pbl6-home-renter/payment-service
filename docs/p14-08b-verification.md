# P14-08b — Allocated receipt notifications

Allocated manual, automatic SePay and reviewed receipts append `notification.requested` in the ledger transaction. Replays and rejected or unallocated receipts create no extra event. `PaymentNotificationConstant` manages the message key, fallback content, invoice deep link and envelope constants. The payload contains unique landlord/linked tenant account IDs and the received amount as a decimal string; sensitive provider data and receipt notes are excluded.

Payment notification retries retain the stored event ID without exhausting their retry budget. No migration or HTTP contract change is required. Refund and adjustment producers remain P14-08e/P14-08f work.

## Review follow-up

- Removed the standalone Community smoke script from this PR. Verification tooling is kept outside the service repository.
- Community's existing `NotificationRequestedSubscriber` persists each recipient once through inbox deduplication. `NotificationDeliveryService` emits `notification:created` to Web and sends FCM using the invoice preference category. No Payment-specific consumer or push channel is required.
- Companion FE branch `fix/p14-08b-payment-notification-ui` registers `payment.received` for Vietnamese/English inbox and toast content, invoice navigation, and payment query refresh when the event arrives.

## Verification

The original run passed build/lint, 211 unit tests and 125 PostgreSQL integration checks in disposable local databases. Four direct deliveries through the real Community subscriber produced one inbox row and two notifications. Live RabbitMQ transport remains pending; direct subscriber checks do not establish broker connectivity.

Before merging, run `npm run build`, `npm run lint`, `npx tsc --project test/tsconfig.json --noEmit` and `npm test -- --runInBand`. PostgreSQL integration suites require explicitly named disposable test databases; do not point them at the deployed `.env` database.
