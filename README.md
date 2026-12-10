# Rentify Payment Service

Payment Service is a NestJS service scaffold intended for deployment. It currently contains shared authentication, health, audit, inbox, and outbox infrastructure. The Payment business module and database migrations have not been implemented.

## Current scope

- `ServiceConstants.PATH` is `payment`, so the health route is `/api/v1/payment/health`.
- The service listens on port `3003` by default in its image.
- The API Gateway already routes `/payments` to this service, but no payment endpoints exist yet.
- Phase 14 issues in `pm/phase-14/issues/` define the work to be assigned and implemented.

Existing Web and Tenancy payment integrations in other repositories still call routes that this scaffold does not provide. Deploying this scaffold only verifies the service/container setup; invoice payment screens and issued-invoice cancellation cannot be accepted until the corresponding Payment tasks are complete.

The copied outbox and audit infrastructure requires its database tables before those workers can operate. Add and review migrations in the assigned foundation task before treating this service as operational. SePay credentials are only placeholders in `.env.example`.

## SePay sandbox reconciliation

Run the Payment migrations and configure `SEPAY_SANDBOX_API_TOKEN` for the Test Mode account. The scheduler runs every 60 seconds by default when a sandbox token is configured. `SEPAY_RECONCILIATION_ENABLED` and `SEPAY_RECONCILIATION_INTERVAL_MS` control the scheduler.

Each cycle reads up to one day per eligible account, overlaps the last 15 minutes, and leaves a one-minute delay for provider data to settle. The first cycle starts from the receiving connection's creation time with the same overlap. A failed read, incomplete pagination, or failed ingest or match leaves the checkpoint for replay.

To recover an older interval, run the backfill with the SePay API v2 bank account ID and inclusive ISO 8601 timestamps at whole-second precision. The account must be active or within its monitoring window.

```sh
npm run sepay:backfill -- <provider-account-id> 2026-12-01T00:00:00Z 2026-12-03T00:00:00Z
npm run sepay:backfill:prod -- <provider-account-id> 2026-12-01T00:00:00Z 2026-12-03T00:00:00Z
```

Backfill uses the same receipt ingest and matcher and leaves the periodic checkpoint untouched. Retry the same interval after a failed run. Cross-channel correlation uses the PM-approved P14-01 assumption that the account ID and bank reference agree between the webhook and API v2.

## Operations monitoring

Operational logs are single lines of `event=<name> key=value`. They never contain raw provider payloads, signatures, tokens or full account numbers; SePay transaction IDs appear as a 12-character SHA-256 fingerprint. Failures carry a `kind` (`sepay_*`, `db_error`, `broker_error`, `peer_unavailable`, ...) that says which dependency to check.

Every five minutes the service logs `event=payment.ops.snapshot` (review queue, outbox age, reconciliation lag) and one `event=payment.ops.alert` per threshold breach. Thresholds are the `PAYMENT_OPS_*` variables in `.env.example`.

Read the logs with the **Fetch Payment Logs** GitHub Actions workflow instead of SSH. The runbook is `docs/runbook-payment-ops.md`.

