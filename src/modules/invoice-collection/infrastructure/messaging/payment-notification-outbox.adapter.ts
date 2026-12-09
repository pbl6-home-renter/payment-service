import { Inject, Injectable } from '@nestjs/common';
import type { TransactionContext } from 'shared/domain/repositories/transaction-context';
import type { InvoiceContext } from 'modules/invoice-context/application/models/invoice-context.model';
import type { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import { OutboxMessage } from 'modules/outbox/domain/entities/outbox-message.entity';
import type { OutboxRepository } from 'modules/outbox/domain/repositories/outbox.repository';
import { OUTBOX_DI_TOKEN } from 'modules/outbox/outbox.di-token';
import type { PaymentNotificationOutboxPort } from '../../application/ports/payment-notification-outbox.port';
import { PaymentReceivedNotificationRequestedEvent } from '../../domain/events/payment-received-notification-requested.event';

@Injectable()
export class PaymentNotificationOutboxAdapter implements PaymentNotificationOutboxPort {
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
}
