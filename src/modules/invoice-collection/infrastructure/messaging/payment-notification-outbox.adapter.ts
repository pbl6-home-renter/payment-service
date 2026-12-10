import { Inject, Injectable } from '@nestjs/common';
import type { TransactionContext } from 'shared/domain/repositories/transaction-context';
import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import type { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import type { InvoiceRefund } from 'modules/invoice-refund/domain/entities/invoice-refund.entity';
import { OutboxMessage } from 'modules/outbox/domain/entities/outbox-message.entity';
import type { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { OUTBOX_DI_TOKEN } from 'modules/outbox/outbox.di-token';
import type { LedgerEntry } from 'modules/receipt-ledger/domain/entities/ledger-entry.entity';
import type { AdjustmentNotificationOutboxPort } from '../../application/ports/adjustment-notification-outbox.port';
import type {
  PaymentNotificationOutboxPort,
  RefundNotificationOutboxPort,
} from '../../application/ports/payment-notification-outbox.port';
import { PaymentAdjustedNotificationRequestedEvent } from '../../domain/events/payment-adjusted-notification-requested.event';
import { PaymentReceivedNotificationRequestedEvent } from '../../domain/events/payment-received-notification-requested.event';
import { PaymentRefundedNotificationRequestedEvent } from '../../domain/events/payment-refunded-notification-requested.event';

@Injectable()
export class PaymentNotificationOutboxAdapter
  implements
    PaymentNotificationOutboxPort,
    RefundNotificationOutboxPort,
    AdjustmentNotificationOutboxPort
{
  constructor(
    @Inject(OUTBOX_DI_TOKEN.REPOSITORY)
    private readonly outbox: OutboxRepository,
  ) {}

  appendReceived(
    receipt: Pick<MoneyReceipt, 'id' | 'amount' | 'occurredAt'>,
    invoice: InvoiceContext,
    context: TransactionContext,
  ): Promise<void> {
    const event = new PaymentReceivedNotificationRequestedEvent(
      receipt.id,
      invoice.invoiceId,
      invoice.landlordId,
      invoice.tenantIds,
      receipt.amount.value,
      receipt.occurredAt,
    );
    return this.outbox.append([OutboxMessage.fromDomainEvent(event)], context);
  }

  appendRefunded(
    refund: Pick<InvoiceRefund, 'id' | 'amount' | 'occurredAt'>,
    invoice: InvoiceContext,
    context: TransactionContext,
  ): Promise<void> {
    const event = new PaymentRefundedNotificationRequestedEvent(
      refund.id,
      invoice.invoiceId,
      invoice.landlordId,
      invoice.tenantIds,
      refund.amount.value,
      refund.occurredAt,
    );
    return this.outbox.append([OutboxMessage.fromDomainEvent(event)], context);
  }

  appendAdjusted(
    entry: Pick<LedgerEntry, 'id' | 'invoiceId' | 'amount' | 'occurredAt'>,
    invoice: InvoiceContext,
    context: TransactionContext,
  ): Promise<void> {
    const event = new PaymentAdjustedNotificationRequestedEvent(
      entry.id,
      entry.invoiceId,
      invoice.landlordId,
      invoice.tenantIds,
      entry.amount.value,
      entry.occurredAt,
    );
    return this.outbox.append([OutboxMessage.fromDomainEvent(event)], context);
  }
}
