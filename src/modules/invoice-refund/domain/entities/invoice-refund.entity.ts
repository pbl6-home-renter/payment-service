import { AggregateRoot } from 'shared/domain/base/aggregate-root';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { IdempotencyRecord } from '../value-objects/idempotency-record.vo';
import { VndAmount } from '../value-objects/vnd-amount.vo';
import {
  InvoiceRefundProps,
  RecordInvoiceRefundProps,
} from './invoice-refund.props';

/**
 * Landlord's declaration that excess money was returned outside Rentify. It never
 * changes receipts or ledger entries; the P14-07c use case checks `amount <= excess`
 * under the invoice collection lock.
 */
export class InvoiceRefund extends AggregateRoot {
  readonly invoiceId: Uuid;
  readonly landlordId: Uuid;
  readonly amount: VndAmount;
  readonly occurredAt: Date;
  readonly actorId: Uuid;
  readonly reason: string;
  readonly idempotency: IdempotencyRecord;

  private constructor(props: InvoiceRefundProps) {
    super(props.id, props.createdAt, props.updatedAt);
    this.invoiceId = props.invoiceId;
    this.landlordId = props.landlordId;
    this.amount = props.amount;
    this.occurredAt = props.occurredAt;
    this.actorId = props.actorId;
    this.reason = props.reason;
    this.idempotency = props.idempotency;
  }

  static record(props: RecordInvoiceRefundProps): InvoiceRefund {
    const reason = props.reason?.trim();
    if (!reason) {
      throw new ValidationException('A refund needs a reason');
    }
    const now = new Date();
    return new InvoiceRefund({
      ...props,
      id: generateUuid(),
      reason,
      createdAt: now,
      updatedAt: now,
    });
  }

  static reconstitute(props: InvoiceRefundProps): InvoiceRefund {
    return new InvoiceRefund(props);
  }
}
