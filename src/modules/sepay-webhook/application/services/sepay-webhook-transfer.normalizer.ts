import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import { BankCode } from 'modules/receiving-connection/domain/value-objects/bank-code.vo';
import type { SepayIncomingReceipt } from '../commands/sepay-receipt-ingest/sepay-receipt-ingest.command';
import type { SepayWebhookIncomingTransfer } from '../ports/sepay-webhook-ingest.port';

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
    occurredAt: parseTransactionDate(transfer.transactionDate),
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

function parseTransactionDate(value?: string): Date | null {
  const timestamp = value?.trim().replace(' ', 'T');
  if (!timestamp || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(timestamp)) {
    return null;
  }

  // SePay documents this timestamp in Vietnam time. Check the calendar date
  // before applying the offset because Date can roll an invalid day forward.
  const wallTime = new Date(`${timestamp}Z`);
  if (
    !Number.isFinite(wallTime.getTime()) ||
    wallTime.toISOString().slice(0, 19) !== timestamp
  ) {
    return null;
  }
  return new Date(`${timestamp}+07:00`);
}

function auditText(value?: string | null): string | null {
  if (!value) return null;
  // PostgreSQL jsonb rejects zero bytes and unpaired UTF-16 surrogates.
  return (
    Buffer.from(value.replaceAll('\0', '')).toString('utf8').trim() || null
  );
}
