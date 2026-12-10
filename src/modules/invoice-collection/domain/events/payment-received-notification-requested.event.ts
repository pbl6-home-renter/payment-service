import type { DomainEvent } from 'shared/domain/base/domain-event';
import { isValidUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentNotificationConstant } from '../constants/payment-notification.constant';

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
    // Tenancy returns linked account IDs, never tenant profile IDs. A tenant
    // without an account must not prevent the landlord's receipt being recorded.
    const recipients = [landlordId, ...(tenantIds ?? [])]
      .filter((id) => typeof id === 'string' && isValidUuid(id))
      .map((id) => id.toLowerCase());
    this.payload = {
      sourceService: PaymentNotificationConstant.SOURCE_SERVICE,
      recipientUserIds: [...new Set(recipients)],
      notification: {
        type: PaymentNotificationConstant.TYPE,
        title: PaymentNotificationConstant.RECEIVED_TITLE,
        body: PaymentNotificationConstant.receivedBody(amount),
        deepLink: PaymentNotificationConstant.invoiceDeepLink(invoiceId),
        data: {
          messageKey: PaymentNotificationConstant.RECEIVED_MESSAGE_KEY,
          invoiceId,
          amount: String(amount),
        },
      },
    };
  }
}
