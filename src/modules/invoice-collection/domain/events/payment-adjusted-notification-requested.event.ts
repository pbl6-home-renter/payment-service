import type { DomainEvent } from 'shared/domain/base/domain-event';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentNotificationConstant } from '../constants/payment-notification.constant';
import { paymentNotificationRequestedPayload } from './payment-notification-requested.payload';

export class PaymentAdjustedNotificationRequestedEvent implements DomainEvent {
  readonly eventType = PaymentNotificationConstant.EVENT_TYPE;
  readonly routingKey = PaymentNotificationConstant.EVENT_TYPE;
  readonly aggregateType =
    PaymentNotificationConstant.ADJUSTMENT_AGGREGATE_TYPE;
  readonly payload: Record<string, unknown>;

  constructor(
    readonly aggregateId: Uuid,
    invoiceId: Uuid,
    landlordId: Uuid,
    tenantIds: readonly Uuid[] | null | undefined,
    delta: number,
    readonly occurredAt: Date,
  ) {
    this.payload = paymentNotificationRequestedPayload(
      invoiceId,
      landlordId,
      tenantIds,
      delta,
      {
        messageKey: PaymentNotificationConstant.ADJUSTED_MESSAGE_KEY,
        title: PaymentNotificationConstant.ADJUSTED_TITLE,
        body: PaymentNotificationConstant.adjustedBody(delta),
        amountField: 'delta',
      },
    );
  }
}
