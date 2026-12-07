import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import { BankCode } from 'modules/receiving-connection/domain/value-objects/bank-code.vo';
import type { SepayIncomingReceipt } from '../commands/sepay-receipt-ingest/sepay-receipt-ingest.command';
import type { SepayWebhookIncomingTransfer } from '../ports/sepay-webhook-ingest.port';
import { parseSepayTransactionTime } from './sepay-transaction-time';

export function normalizeSepayWebhookTransfer(
  transfer: SepayWebhookIncomingTransfer,
): SepayIncomingReceipt {
  const bankCode = BankCode.tryCreate(transfer.gateway);
  const accountNumber = transfer.accountNumber.replace(/\s+/g, '');
  const bankReference = transfer.referenceCode?.trim() || null;
  const paymentCode = transfer.code?.trim().toUpperCase() ?? '';

  return {
    providerTransactionId: String(transfer.id),
    bankCode:
      bankCode && /^[A-Z0-9_-]{1,20}$/.test(bankCode.value) ? bankCode : null,
    accountNumber: /^\d{1,50}$/.test(accountNumber) ? accountNumber : null,
    bankReference:
      bankReference === auditText(bankReference) ? bankReference : null,
    amount: VndAmount.of(transfer.transferAmount),
    occurredAt: parseSepayTransactionTime(transfer.transactionDate),
    paymentCode: /^[A-Z0-9_-]{1,50}$/.test(paymentCode) ? paymentCode : null,
    // Keep the provider's free text and account details in internal audit only.
    auditData: {
      gateway: auditText(transfer.gateway),
      accountNumber: auditText(transfer.accountNumber),
      referenceCode: auditText(transfer.referenceCode),
      transactionDate: auditText(transfer.transactionDate),
      content: auditText(transfer.content),
      code: auditText(transfer.code),
    },
  };
}

function auditText(value?: string | null): string | null {
  if (!value) return null;
  // PostgreSQL jsonb rejects zero bytes and unpaired UTF-16 surrogates.
  return (
    Buffer.from(value.replaceAll('\0', '')).toString('utf8').trim() || null
  );
}
