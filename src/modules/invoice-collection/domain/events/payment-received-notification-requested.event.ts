import type { DomainEvent } from 'shared/domain/base/domain-event';
import { isValidUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';

export class PaymentReceivedNotificationRequestedEvent implements DomainEvent {
  readonly eventType = 'notification.requested';
  readonly routingKey = 'notification.requested';
  readonly aggregateType = 'MoneyReceipt';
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
      sourceService: 'payment-service',
      recipientUserIds: [...new Set(recipients)],
      notification: {
        type: 'invoice',
        title: 'Payment received',
        body: `A payment of ${amount} VND has been received for your invoice.`,
        deepLink: `/invoices/${invoiceId}`,
        data: {
          messageKey: 'payment.received',
          invoiceId,
          amount: String(amount),
        },
      },
    };
  }
}
