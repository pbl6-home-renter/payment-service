# P14-08b — Allocated receipt notifications

Implementation is ready for review. Live RabbitMQ transport verification remains pending.

## Behavior

- Manual receipts, automatic SePay allocation, reviewed receipts and allocation after a failed invoice cancellation append `notification.requested` in the ledger transaction.
- Replays, rejected allocations, quarantined receipts, receipts awaiting review and receipts held during cancellation do not create another notification.
- The event uses the persisted outbox UUID for every publish attempt. It contains `sourceService: payment-service`, unique landlord/linked tenant account IDs, `type: invoice`, `/invoices/{invoiceId}`, and `data: { messageKey: payment.received, invoiceId, amount }`. Amount is the full received VND integer as a decimal string, including partial payments and overpayments.
- Missing tenant accounts leave the landlord as recipient. The payload is constructed from explicit fields; bank account numbers, raw webhook data, tokens and receipt notes are excluded.
- Payment notification retries use the existing capped exponential backoff without exhausting the retry budget. Other event producers retain their configured attempt limit.
- Existing outbox persistence and migrations are reused. No new HTTP contract, OpenAPI change or schema migration is required. Refund and adjustment events remain P14-08e/P14-08f work.

## Verification on 2026-12-09

| Check | Result |
| --- | --- |
| Production build | Passed |
| Lint | Passed |
| Test TypeScript check | Passed |
| Unit suite | 21 suites, 211 tests passed |
| PostgreSQL integration suite | 9 suites, 125 tests passed |
| Community consumer and persistence | Passed: four deliveries of the same event produced one inbox row and two notifications, one per recipient |
| Live RabbitMQ transport | Pending: configured broker timed out on TCP port 5672 from this workstation |

The integration suite covers concurrent manual retries, actual received amounts, missing tenant accounts, rejected allocations, outbox/ledger/receipt rollback, invisibility before commit, webhook replay, cancellation holds and release, review allocation and retry beyond the ordinary attempt budget. Broker failure/confirm loss is injected at the publisher port; retry retains the same UUID and stops after confirmation.

Tests ran on disposable local PostgreSQL databases. Unicode tests require UTF-8; Windows' initial WIN1252 test database was replaced with a UTF-8 disposable database before the full passing run. The deployed databases from `.env` were not modified.

## Repeat the integration checks

Use dedicated disposable PostgreSQL databases. Each suite validates its database name before starting, and its migration/fixture code writes test data. Set these environment variables to the corresponding database URLs:

| Environment variable | Database name |
| --- | --- |
| `P14_NOTIFICATION_TEST_DATABASE_URL` | `p14_notifications_test` |
| `P14_ALLOCATION_TEST_DATABASE_URL` | `p14_sepay_allocation_test` |
| `P14_MANUAL_RECEIPT_TEST_DATABASE_URL` | `p14_manual_receipts_test` |
| `P14_RECEIPT_REVIEW_TEST_DATABASE_URL` | `p14_receipt_review_test` |
| `P14_EXCESS_REFUND_TEST_DATABASE_URL` | `p14_excess_refunds_test` |
| `P14_QR_TEST_DATABASE_URL` | `p14_invoice_qr_test` |
| `P14_RECONCILIATION_TEST_DATABASE_URL` | `p14_sepay_reconciliation_test` |
| `P14_SEPAY_WEBHOOK_TEST_DATABASE_URL` | `p14_sepay_webhook_test` |
| `P14_RECEIVING_ACCOUNT_TEST_DATABASE_URL` | `p14_receiving_account_test` |

```sh
npm run build
npm run lint
npx tsc --project test/tsconfig.json --noEmit
npm test -- --runInBand
npm test -- --runInBand --roots test/integration
```

## Repeat the Community smoke

Install dependencies in the sibling `community-service` checkout. Set `COMMUNITY_SERVICE_DIR` if it is located elsewhere. Set `P14_COMMUNITY_SMOKE_DATABASE_URL` to a disposable database named `p14_community_notifications_test`; the smoke synchronizes only Community's notification and inbox entities there. Delivery to real push/realtime channels is replaced with a collector.

For the outstanding broker check, set `P14_COMMUNITY_SMOKE_RABBITMQ_URL` to a reachable test broker and run:

```sh
node scripts/payment-notification-community-smoke.cjs
```

This creates an isolated temporary exchange and exclusive queue, confirms publication, passes four copies of one producer event through the real Community subscriber and repositories, checks one inbox/two notification rows, and removes the test exchange. It does not use the application's live notification queue.

To repeat the completed consumer/database check without RabbitMQ, leave the broker variable unset and explicitly run:

```sh
node scripts/payment-notification-community-smoke.cjs --direct
```

Optional `P14_COMMUNITY_SMOKE_RESULT_PATH` writes the count-only result as JSON. Keep the tracker awaiting review until the live transport smoke and reviewer acceptance are recorded.
