import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { MoneyReceipt } from 'modules/money-receipt/domain/entities/money-receipt.entity';
import type { SepayReceiptQuarantineReason } from 'modules/money-receipt/domain/entities/money-receipt.props';
import { MoneyReceiptReviewReason } from 'modules/money-receipt/domain/enums/money-receipt-review-reason.enum';
import type {
  MoneyReceiptInsertResult,
  MoneyReceiptRepository,
} from 'modules/money-receipt/domain/repositories/money-receipt.repository';
import { SepaySourceKey } from 'modules/money-receipt/domain/value-objects/sepay-source-key.vo';
import { MONEY_RECEIPT_DI_TOKEN } from 'modules/money-receipt/money-receipt.di-token';
import { PaymentEnvironment } from 'modules/receiving-connection/domain/enums/payment-environment.enum';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { RECEIVING_CONNECTION_DI_TOKEN } from 'modules/receiving-connection/receiving-connection.di-token';
import { SepayReceiptIngestCommand } from './sepay-receipt-ingest.command';

@CommandHandler(SepayReceiptIngestCommand)
export class SepayReceiptIngestCommandHandler implements ICommandHandler<
  SepayReceiptIngestCommand,
  MoneyReceiptInsertResult
> {
  constructor(
    @Inject(MONEY_RECEIPT_DI_TOKEN.REPOSITORY)
    private readonly receipts: MoneyReceiptRepository,
    @Inject(RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY)
    private readonly connections: ReceivingConnectionRepository,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
  ) {}

  execute(
    command: SepayReceiptIngestCommand,
  ): Promise<MoneyReceiptInsertResult> {
    const transfer = command.transfer;
    return this.unitOfWork.run(async (context) => {
      await this.receipts.lockSepayIdentity(
        transfer.providerTransactionId,
        context,
      );
      const existing = await this.receipts.findByProviderTransactionId(
        transfer.providerTransactionId,
        context,
      );
      if (existing) {
        return { receipt: existing, inserted: false };
      }

      const receivedAt = new Date();
      const matches =
        transfer.verifiedProviderAccountId !== null &&
        transfer.bankCode &&
        transfer.accountNumber
          ? await this.connections.findMatchableByBankAccount(
              PaymentEnvironment.SANDBOX,
              transfer.bankCode,
              transfer.accountNumber,
              receivedAt,
              context,
            )
          : [];
      const [match] = matches;
      const connection =
        matches.length === 1 &&
        (transfer.verifiedProviderAccountId === undefined ||
          transfer.verifiedProviderAccountId === match.providerAccountId)
          ? match
          : undefined;
      let quarantineReason: SepayReceiptQuarantineReason | undefined;
      if (matches.length > 1) {
        quarantineReason = MoneyReceiptReviewReason.AMBIGUOUS;
      } else if (!connection) {
        quarantineReason = MoneyReceiptReviewReason.UNKNOWN_ACCOUNT;
      } else if (
        !SepaySourceKey.tryOf(
          connection.providerAccountId,
          transfer.bankReference,
        )
      ) {
        quarantineReason = MoneyReceiptReviewReason.MISSING_SOURCE_KEY;
      } else if (!transfer.occurredAt) {
        quarantineReason = MoneyReceiptReviewReason.AMBIGUOUS;
      }

      const receipt = MoneyReceipt.recordSepay({
        providerTransactionId: transfer.providerTransactionId,
        providerAccountId: connection?.providerAccountId,
        bankReference: transfer.bankReference,
        amount: transfer.amount,
        // The receipt schema requires an instant, including for quarantined bank times.
        occurredAt: transfer.occurredAt ?? receivedAt,
        paymentCode: transfer.paymentCode,
        bankCode: transfer.bankCode?.value,
        content:
          typeof transfer.auditData.content === 'string'
            ? transfer.auditData.content
            : null,
        rawPayload: transfer.auditData,
        landlordId: connection?.landlordId,
        receivingConnectionId: connection?.id,
        quarantineReason,
      });
      const result = await this.receipts.insertOnce(receipt, context);
      if (
        result.receipt.providerTransactionId !== transfer.providerTransactionId
      ) {
        // Webhook and API v2 use different IDs even when the source key matches.
        await this.receipts.recordSepayIdentity(
          result.receipt.id,
          transfer.providerTransactionId,
          context,
        );
      }
      return result;
    });
  }
}
