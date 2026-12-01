import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { VndAmount } from '../value-objects/vnd-amount.vo';

/** Full state of a stored QR issuance; `createdAt` is the issue time. */
export interface PaymentQrIssuanceProps {
  id: Uuid;
  paymentReferenceId: Uuid;
  receivingConnectionId: Uuid;
  /** Remaining amount shown on the QR at issue time. */
  amount: VndAmount;
  issuedByUserId: Uuid;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePaymentQrIssuanceProps {
  paymentReferenceId: Uuid;
  receivingConnectionId: Uuid;
  amount: VndAmount;
  issuedByUserId: Uuid;
}
