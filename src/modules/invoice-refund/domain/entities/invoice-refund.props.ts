import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IdempotencyRecord } from '../value-objects/idempotency-record.vo';
import { VndAmount } from '../value-objects/vnd-amount.vo';

/** Full state of a stored refund record, used to reconstitute it. */
export interface InvoiceRefundProps {
  id: Uuid;
  /** Tenancy invoice UUID. */
  invoiceId: Uuid;
  landlordId: Uuid;
  amount: VndAmount;
  /** When the landlord returned the excess outside Rentify. */
  occurredAt: Date;
  actorId: Uuid;
  reason: string;
  idempotency: IdempotencyRecord;
  createdAt: Date;
  updatedAt: Date;
}

export interface RecordInvoiceRefundProps {
  invoiceId: Uuid;
  landlordId: Uuid;
  amount: VndAmount;
  occurredAt: Date;
  actorId: Uuid;
  reason: string;
  idempotency: IdempotencyRecord;
}
