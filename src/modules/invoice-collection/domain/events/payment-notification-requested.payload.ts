import { isValidUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentNotificationConstant } from '../constants/payment-notification.constant';

export function paymentNotificationRequestedPayload(
  invoiceId: Uuid,
  landlordId: Uuid,
  tenantIds: readonly Uuid[] | null | undefined,
  amount: number,
  content: {
    messageKey: string;
    title: string;
    body: string;
    amountField?: 'amount' | 'delta';
  },
): Record<string, unknown> {
  // Tenancy supplies linked account IDs. An unlinked tenant has no recipient ID.
  const recipients = [landlordId, ...(tenantIds ?? [])]
    .filter((id) => typeof id === 'string' && isValidUuid(id))
    .map((id) => id.toLowerCase());

  return {
    sourceService: PaymentNotificationConstant.SOURCE_SERVICE,
    recipientUserIds: [...new Set(recipients)],
    notification: {
      type: PaymentNotificationConstant.TYPE,
      title: content.title,
      body: content.body,
      deepLink: PaymentNotificationConstant.invoiceDeepLink(invoiceId),
      data: {
        messageKey: content.messageKey,
        invoiceId,
        [content.amountField ?? 'amount']: String(amount),
      },
    },
  };
}
