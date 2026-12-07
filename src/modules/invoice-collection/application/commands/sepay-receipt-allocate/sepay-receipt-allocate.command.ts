import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

/** Runs after the SePay receipt is committed: by the webhook, its replays and API v2 reconciliation. */
export class SepayReceiptAllocateCommand {
  constructor(readonly receiptId: Uuid) {}
}
