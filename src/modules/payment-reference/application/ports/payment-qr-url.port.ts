import type { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';
import type { PaymentCode } from '../../domain/value-objects/payment-code.vo';
import type { VndAmount } from '../../domain/value-objects/vnd-amount.vo';

export interface PaymentQrUrlPort {
  build(account: BankAccount, amount: VndAmount, code: PaymentCode): string;
}
