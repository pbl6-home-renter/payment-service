import type { CommandBus } from '@nestjs/cqrs';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceVoidCompleteCommand } from 'modules/invoice-collection/application/commands/invoice-void-complete/invoice-void-complete.command';
import { InvoiceVoidRecoveryConstant } from 'modules/invoice-collection/application/invoice-void-recovery/invoice-void-recovery.constant';
import { InvoiceVoidRecoveryHandler } from 'modules/invoice-collection/application/invoice-void-recovery/invoice-void-recovery.handler';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { DependencyUnavailableException } from 'modules/invoice-context/domain/exceptions/dependency-unavailable.exception';
import { InvoiceCollectionLock } from 'modules/receipt-ledger/domain/entities/invoice-collection-lock.entity';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';

function pendingLock(): InvoiceCollectionLock {
  const lock = InvoiceCollectionLock.open(generateUuid(), generateUuid());
  lock.reserveVoid(generateUuid(), 0);
  return lock;
}

describe('InvoiceVoidRecoveryHandler', () => {
  const now = new Date('2026-12-07T10:00:00Z');
  let stale: InvoiceCollectionLock[];
  let statuses: Map<string, InvoiceStatus | Error>;
  let invoiceLocks: jest.Mocked<InvoiceCollectionLockRepository>;
  let commandBus: jest.Mocked<CommandBus>;
  let handler: InvoiceVoidRecoveryHandler;

  beforeEach(() => {
    stale = [];
    statuses = new Map();
    invoiceLocks = {
      findPendingVoidsOlderThan: jest.fn(async () => stale),
    } as unknown as jest.Mocked<InvoiceCollectionLockRepository>;
    const invoices: InvoiceContextReader = {
      get: jest.fn(async (invoiceId) => {
        const status = statuses.get(invoiceId);
        if (status instanceof Error) {
          throw status;
        }
        return {
          invoiceId,
          landlordId: generateUuid(),
          totalAmount: 1_000_000,
          invoiceStatus: status ?? InvoiceStatus.ISSUED,
          tenantIds: [],
        };
      }),
    };
    commandBus = {
      execute: jest.fn(async () => undefined),
    } as unknown as jest.Mocked<CommandBus>;
    handler = new InvoiceVoidRecoveryHandler(
      invoiceLocks,
      invoices,
      commandBus,
    );
  });

  it('only looks at reservations older than the stale threshold', async () => {
    await handler.execute(now);
    expect(invoiceLocks.findPendingVoidsOlderThan).toHaveBeenCalledWith(
      new Date(now.getTime() - InvoiceVoidRecoveryConstant.STALE_AFTER_MS),
      InvoiceVoidRecoveryConstant.BATCH_SIZE,
    );
  });

  it('finalizes a reservation whose invoice Tenancy already voided', async () => {
    const lock = pendingLock();
    stale = [lock];
    statuses.set(lock.invoiceId, InvoiceStatus.VOID);

    await handler.execute(now);

    expect(commandBus.execute).toHaveBeenCalledWith(
      new InvoiceVoidCompleteCommand(
        lock.invoiceId,
        lock.cancellationId!,
        true,
      ),
    );
  });

  it('never releases an invoice that is still issued', async () => {
    stale = [pendingLock()];
    await handler.execute(now);
    expect(commandBus.execute).not.toHaveBeenCalled();
  });

  it('retries later when Tenancy is unavailable and keeps going after failures', async () => {
    const down = pendingLock();
    const broken = pendingLock();
    const voided = pendingLock();
    stale = [down, broken, voided];
    statuses.set(down.invoiceId, new DependencyUnavailableException());
    statuses.set(broken.invoiceId, new Error('boom'));
    statuses.set(voided.invoiceId, InvoiceStatus.VOID);

    await handler.execute(now);

    expect(commandBus.execute).toHaveBeenCalledTimes(1);
    expect(commandBus.execute).toHaveBeenCalledWith(
      new InvoiceVoidCompleteCommand(
        voided.invoiceId,
        voided.cancellationId!,
        true,
      ),
    );
  });
});
