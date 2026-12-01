import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { AllocationSource } from '../enums/allocation-source.enum';
import { LedgerEntryKind } from '../enums/ledger-entry-kind.enum';
import { IdempotencyRecord } from '../value-objects/idempotency-record.vo';
import { SignedVndAmount } from '../value-objects/signed-vnd-amount.vo';
import { VndAmount } from '../value-objects/vnd-amount.vo';

/** Full state of a stored ledger entry, used to reconstitute it. */
export interface LedgerEntryProps {
  id: Uuid;
  /** money-receipt module row; referenced by UUID only. */
  receiptId: Uuid;
  /** Tenancy invoice UUID. */
  invoiceId: Uuid;
  landlordId: Uuid;
  kind: LedgerEntryKind;
  /** Positive for allocations, signed for adjustments. */
  amount: SignedVndAmount;
  /** Allocations only. */
  allocationSource: AllocationSource | null;
  reason: string | null;
  /** Null for automatic allocations. */
  actorId: Uuid | null;
  /** Allocation: when the money moved. Adjustment: when it was recorded. */
  occurredAt: Date;
  /** Adjustments only. */
  idempotency: IdempotencyRecord | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AllocateReceiptProps {
  receiptId: Uuid;
  invoiceId: Uuid;
  landlordId: Uuid;
  /** Full actually-received amount of the receipt. */
  amount: VndAmount;
  source: AllocationSource;
  /** Receipt `occurredAt`. */
  occurredAt: Date;
  actorId?: Uuid | null;
  /** Required for review allocations. */
  reason?: string | null;
}

export interface AdjustReceiptProps {
  delta: SignedVndAmount;
  reason: string;
  actorId: Uuid;
  idempotency: IdempotencyRecord;
}
