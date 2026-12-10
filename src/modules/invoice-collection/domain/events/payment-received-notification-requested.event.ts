import type { DomainEvent } from 'shared/domain/base/domain-event';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentNotificationConstant } from '../constants/payment-notification.constant';
import { paymentNotificationRequestedPayload } from './payment-notification-requested.payload';

export class PaymentReceivedNotificationRequestedEvent implements DomainEvent {
  readonly eventType = PaymentNotificationConstant.EVENT_TYPE;
  readonly routingKey = PaymentNotificationConstant.EVENT_TYPE;
  readonly aggregateType = PaymentNotificationConstant.RECEIPT_AGGREGATE_TYPE;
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
        messageKey: PaymentNotificationConstant.RECEIVED_MESSAGE_KEY,
        title: PaymentNotificationConstant.RECEIVED_TITLE,
        body: PaymentNotificationConstant.receivedBody(amount),
      },
    );
  }
}
