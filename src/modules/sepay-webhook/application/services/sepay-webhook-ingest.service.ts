import { Injectable } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { SepayReceiptAllocateCommand } from 'modules/invoice-collection/application/commands/sepay-receipt-allocate/sepay-receipt-allocate.command';
import type { SepayReceiptAllocateResult } from 'modules/invoice-collection/application/models/sepay-receipt-allocate-result.model';
import type { MoneyReceiptInsertResult } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { SepayWebhookIngestOutcome } from '../enums/sepay-webhook-ingest-outcome.enum';
import type { SepayWebhookIngestResult } from '../models/sepay-webhook-ingest-result.model';
import type {
  SepayWebhookIncomingTransfer,
  SepayWebhookIngestPort,
} from '../ports/sepay-webhook-ingest.port';
import { SepayReceiptIngestCommand } from '../commands/sepay-receipt-ingest/sepay-receipt-ingest.command';
import { normalizeSepayWebhookTransfer } from './sepay-webhook-transfer.normalizer';

@Injectable()
export class SepayWebhookIngestService implements SepayWebhookIngestPort {
  constructor(private readonly commands: CommandBus) {}

  async ingest(
    transfer: SepayWebhookIncomingTransfer,
  ): Promise<SepayWebhookIngestResult> {
    const command = new SepayReceiptIngestCommand(
      normalizeSepayWebhookTransfer(transfer),
    );
    const result = await this.commands.execute<
      SepayReceiptIngestCommand,
      MoneyReceiptInsertResult
    >(command);

    // The receipt is committed first. If matching fails (Tenancy or DB down), the
    // error becomes a 5xx so SePay retries; the replay is a duplicate whose receipt
    // still awaits a match, and the idempotent matcher runs again (P14-06c).
    let allocation: SepayReceiptAllocateResult | undefined;
    if (result.receipt.isAwaitingMatch()) {
      allocation = await this.commands.execute<
        SepayReceiptAllocateCommand,
        SepayReceiptAllocateResult
      >(new SepayReceiptAllocateCommand(result.receipt.id));
    }
    return {
      outcome: result.inserted
        ? SepayWebhookIngestOutcome.STORED
        : SepayWebhookIngestOutcome.DUPLICATE,
      receiptId: result.receipt.id,
      receiptStatus: result.receipt.status,
      allocation: allocation?.outcome,
    };
  }
}
