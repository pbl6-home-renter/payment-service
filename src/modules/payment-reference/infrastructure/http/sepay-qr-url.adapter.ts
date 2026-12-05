import { Injectable } from '@nestjs/common';
import type { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';
import type { PaymentQrUrlPort } from '../../application/ports/payment-qr-url.port';
import type { PaymentCode } from '../../domain/value-objects/payment-code.vo';
import type { VndAmount } from '../../domain/value-objects/vnd-amount.vo';

@Injectable()
export class SepayQrUrlAdapter implements PaymentQrUrlPort {
  build(account: BankAccount, amount: VndAmount, code: PaymentCode): string {
    const query = new URLSearchParams({
      acc: account.accountNumber,
      bank: account.bankCode,
      amount: String(amount.value),
      des: code.value,
    });
    return `https://qr.sepay.vn/img?${query}`;
  }
}
