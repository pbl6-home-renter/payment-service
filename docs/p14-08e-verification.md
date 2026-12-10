# P14-08e — Refund notification verification

## Problem and change

PAY-21 persisted a refund but did not append a notification to the Payment outbox. The tested invoice had two refund records (100,000 and 60,000 VND) and no related outbox records.

New refunds now append `notification.requested` with `data.messageKey=payment.refunded`, the invoice ID, refunded amount as a string, and unique linked landlord/tenant account IDs. The outbox row uses the refund as its aggregate and commits in the refund transaction. An append failure rolls back both records. Idempotent replay and rejected refunds do not append another event. Broker retries retain the persisted outbox event ID through the existing relay.

The change does not add an endpoint or change the refund response. It requires no migration. Existing refunds are not backfilled by API replay.

## Branch dependency

`fix/p14-08e-refund-notifications` is based on P14-08b (`0048ece`), which supplies the shared Payment notification adapter, module registration and relay retry policy. P14-08b must be merged before this branch targets `main`, or reviewed as the prerequisite in a stacked change.

## Verification on 2026-12-10

- `npm run build`: passed.
- `npm run lint`: passed.
- `npm test -- --runInBand`: 21 suites, 211 tests passed.
- Existing refund HTTP integration suite: 6 tests passed against an isolated PostgreSQL database on localhost, with a local Tenancy/auth fixture.
- Real Payment repositories and unit of work on isolated PostgreSQL verified:
  - One refund and one outbox event commit together with the expected message key, amount, invoice deep link, and deduplicated recipients.
  - API replay keeps the refund and event IDs without inserting a second event.
  - Refunds exceeding the excess produce no event.
  - An invoice without linked tenant accounts still creates the landlord notification.
  - A forced failure after the outbox insert rolls back both refund and event; retry then commits once.
  - Concurrent identical-key retries produce one refund/event.
  - Concurrent different-key refunds exceeding the combined available excess produce only one successful refund/event.
- The real Community subscriber was invoked four times, including concurrent redelivery, with the refund envelope in a separate isolated database. Result: one inbox row, two notification rows and two deliveries for landlord and tenant, with `payment.refunded`, amount and invoice deep link preserved.

No shared/deployed database was modified during verification of the fix. The standalone verification scripts and JSON evidence are in the workspace `outputs/` directory rather than the service repository.

## Remaining deployment verification

The Community check used direct subscriber invocation; a real RabbitMQ transport was not exercised. The branch has not been deployed. After deployment, rerun PAY-21 using a new refund and verify outbox publication, two persisted notifications and client rendering. Old test refunds require a separately scoped backfill if historical notifications are needed.
