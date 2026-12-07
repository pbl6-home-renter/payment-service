import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { SepayTransferWindow } from '../../ports/sepay-transaction-reader.port';

export interface SepayBackfill extends SepayTransferWindow {
  providerAccountId: Uuid;
}

export class SepayTransactionsReconcileCommand {
  constructor(readonly backfill?: SepayBackfill) {}
}
