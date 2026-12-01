import { BaseEntity } from 'shared/domain/base/base.entity';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { VndAmount } from '../value-objects/vnd-amount.vo';
import {
  CreatePaymentQrIssuanceProps,
  PaymentQrIssuanceProps,
} from './payment-qr-issuance.props';

/**
 * Proof that a code/receiving-account pair was shown on a QR. The matcher only
 * auto-allocates money whose code and account form a pair recorded here.
 * It is not a money receipt. `createdAt` is the issue time.
 */
export class PaymentQrIssuance extends BaseEntity {
  private constructor(
    id: Uuid,
    readonly paymentReferenceId: Uuid,
    readonly receivingConnectionId: Uuid,
    readonly amount: VndAmount,
    readonly issuedByUserId: Uuid,
    createdAt: Date,
    updatedAt: Date,
  ) {
    super(id, createdAt, updatedAt);
  }

  static create(props: CreatePaymentQrIssuanceProps): PaymentQrIssuance {
    const now = new Date();
    return PaymentQrIssuance.reconstitute({
      ...props,
      id: generateUuid(),
      createdAt: now,
      updatedAt: now,
    });
  }

  static reconstitute(props: PaymentQrIssuanceProps): PaymentQrIssuance {
    return new PaymentQrIssuance(
      props.id,
      props.paymentReferenceId,
      props.receivingConnectionId,
      props.amount,
      props.issuedByUserId,
      props.createdAt,
      props.updatedAt,
    );
  }
}
