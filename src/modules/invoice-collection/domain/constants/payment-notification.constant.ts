import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class PaymentNotificationConstant {
  static readonly EVENT_TYPE = 'notification.requested';
  static readonly SOURCE_SERVICE = 'payment-service';
  static readonly RECEIPT_AGGREGATE_TYPE = 'MoneyReceipt';
  static readonly REFUND_AGGREGATE_TYPE = 'InvoiceRefund';
  static readonly ADJUSTMENT_AGGREGATE_TYPE = 'LedgerEntry';
  static readonly TYPE = 'invoice';
  static readonly RECEIVED_MESSAGE_KEY = 'payment.received';
  static readonly RECEIVED_TITLE = 'Payment received';
  static readonly REFUNDED_MESSAGE_KEY = 'payment.refunded';
  static readonly REFUNDED_TITLE = 'Excess payment refunded';
  static readonly ADJUSTED_MESSAGE_KEY = 'payment.adjusted';
  static readonly ADJUSTED_TITLE = 'Payment adjusted';

  static receivedBody(amount: number): string {
    return `A payment of ${amount} VND has been received for your invoice.`;
  }

  static refundedBody(amount: number): string {
    return `An excess payment of ${amount} VND has been refunded for your invoice.`;
  }

  static adjustedBody(delta: number): string {
    const signedDelta = delta > 0 ? `+${delta}` : String(delta);
    return `A manual payment for your invoice was adjusted by ${signedDelta} VND.`;
  }

  static invoiceDeepLink(invoiceId: Uuid): string {
    return `/invoices/${invoiceId}`;
  }
}
