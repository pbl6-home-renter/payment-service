import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentEnvironment } from '../enums/payment-environment.enum';
import { ReceivingConnectionStatus } from '../enums/receiving-connection-status.enum';
import { BankAccount } from '../value-objects/bank-account.vo';

/** Full state of a stored receiving connection, used to reconstitute it. */
export interface ReceivingConnectionProps {
  id: Uuid;
  landlordId: Uuid;
  environment: PaymentEnvironment;
  providerAccountId: string;
  bankAccount: BankAccount;
  status: ReceivingConnectionStatus;
  /** Set while monitored: last moment a replaced account may still auto-match money. */
  monitorUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Input for an account that SePay sandbox has just verified. */
export interface CreateVerifiedReceivingConnectionProps {
  landlordId: Uuid;
  environment: PaymentEnvironment;
  providerAccountId: string;
  bankAccount: BankAccount;
}
