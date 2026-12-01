import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentCode } from '../value-objects/payment-code.vo';

/** Full state of a stored payment reference, used to reconstitute it. */
export interface PaymentReferenceProps {
  id: Uuid;
  /** Tenancy invoice UUID. */
  invoiceId: Uuid;
  landlordId: Uuid;
  code: PaymentCode;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePaymentReferenceProps {
  invoiceId: Uuid;
  landlordId: Uuid;
}
