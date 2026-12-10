import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class PaymentNotificationConstant {
  static readonly EVENT_TYPE = 'notification.requested';
  static readonly SOURCE_SERVICE = 'payment-service';
  static readonly RECEIPT_AGGREGATE_TYPE = 'MoneyReceipt';
  static readonly TYPE = 'invoice';
  static readonly RECEIVED_MESSAGE_KEY = 'payment.received';
  static readonly RECEIVED_TITLE = 'Payment received';

  static receivedBody(amount: number): string {
    return `A payment of ${amount} VND has been received for your invoice.`;
  }

  static invoiceDeepLink(invoiceId: Uuid): string {
    return `/invoices/${invoiceId}`;
  }
}
