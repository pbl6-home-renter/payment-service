import type { DomainEvent } from 'shared/domain/base/domain-event';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentNotificationConstant } from '../constants/payment-notification.constant';
import { paymentNotificationRequestedPayload } from './payment-notification-requested.payload';

export class PaymentRefundedNotificationRequestedEvent implements DomainEvent {
  readonly eventType = PaymentNotificationConstant.EVENT_TYPE;
  readonly routingKey = PaymentNotificationConstant.EVENT_TYPE;
  readonly aggregateType = PaymentNotificationConstant.REFUND_AGGREGATE_TYPE;
  readonly payload: Record<string, unknown>;

  constructor(
    readonly aggregateId: Uuid,
    invoiceId: Uuid,
    landlordId: Uuid,
    tenantIds: readonly Uuid[] | null | undefined,
    amount: number,
    readonly occurredAt: Date,
  ) {
    this.payload = paymentNotificationRequestedPayload(
      invoiceId,
      landlordId,
      tenantIds,
      amount,
      {
        messageKey: PaymentNotificationConstant.REFUNDED_MESSAGE_KEY,
        title: PaymentNotificationConstant.REFUNDED_TITLE,
        body: PaymentNotificationConstant.refundedBody(amount),
      },
    );
  }
}
