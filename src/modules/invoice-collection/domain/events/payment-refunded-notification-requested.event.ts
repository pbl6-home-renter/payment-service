import type { DomainEvent } from 'shared/domain/base/domain-event';
import { isValidUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';

export class PaymentRefundedNotificationRequestedEvent implements DomainEvent {
  readonly eventType = 'notification.requested';
  readonly routingKey = 'notification.requested';
  readonly aggregateType = 'InvoiceRefund';
  readonly payload: Record<string, unknown>;

  constructor(
    readonly aggregateId: Uuid,
    invoiceId: Uuid,
    landlordId: Uuid,
    tenantIds: readonly Uuid[] | null | undefined,
    amount: number,
    readonly occurredAt: Date,
  ) {
    const recipients = [landlordId, ...(tenantIds ?? [])]
      .filter((id) => typeof id === 'string' && isValidUuid(id))
      .map((id) => id.toLowerCase());
    this.payload = {
      sourceService: 'payment-service',
      recipientUserIds: [...new Set(recipients)],
      notification: {
        type: 'invoice',
        title: 'Excess payment refunded',
        body: `An excess payment of ${amount} VND has been refunded for your invoice.`,
        deepLink: `/invoices/${invoiceId}`,
        data: {
          messageKey: 'payment.refunded',
          invoiceId,
          amount: String(amount),
        },
      },
    };
  }
}
