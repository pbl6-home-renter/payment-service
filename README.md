# Rentify Payment Service

Payment Service is a NestJS service scaffold intended for deployment. It currently contains shared authentication, health, audit, inbox, and outbox infrastructure. The Payment business module and database migrations have not been implemented.

## Current scope

- `ServiceConstants.PATH` is `payment`, so the health route is `/api/v1/payment/health`.
- The service listens on port `3003` by default in its image.
- The API Gateway already routes `/payments` to this service, but no payment endpoints exist yet.
- Phase 14 issues in `pm/phase-14/issues/` define the work to be assigned and implemented.

Existing Web and Tenancy payment integrations in other repositories still call routes that this scaffold does not provide. Deploying this scaffold only verifies the service/container setup; invoice payment screens and issued-invoice cancellation cannot be accepted until the corresponding Payment tasks are complete.

The copied outbox and audit infrastructure requires its database tables before those workers can operate. Add and review migrations in the assigned foundation task before treating this service as operational. SePay credentials are only placeholders in `.env.example`.
