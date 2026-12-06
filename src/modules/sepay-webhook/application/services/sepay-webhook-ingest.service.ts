import { Injectable } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import type { MoneyReceiptInsertResult } from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import type {
  SepayWebhookIncomingTransfer,
  SepayWebhookIngestPort,
  SepayWebhookIngestResult,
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
    return result.inserted ? 'stored' : 'duplicate';
  }
}
