import { AggregateRoot } from 'shared/domain/base/aggregate-root';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentCode } from '../value-objects/payment-code.vo';
import {
  CreatePaymentReferenceProps,
  PaymentReferenceProps,
} from './payment-reference.props';

/**
 * The single, permanent transfer code of an invoice. Created when the QR is opened
 * for the first time; it never changes when the account or remaining amount changes.
 */
export class PaymentReference extends AggregateRoot {
  private constructor(
    id: Uuid,
    readonly invoiceId: Uuid,
    readonly landlordId: Uuid,
    readonly code: PaymentCode,
    createdAt: Date,
    updatedAt: Date,
  ) {
    super(id, createdAt, updatedAt);
  }

  static create(props: CreatePaymentReferenceProps): PaymentReference {
    const now = new Date();
    return PaymentReference.reconstitute({
      ...props,
      id: generateUuid(),
      code: PaymentCode.generate(),
      createdAt: now,
      updatedAt: now,
    });
  }

  static reconstitute(props: PaymentReferenceProps): PaymentReference {
    return new PaymentReference(
      props.id,
      props.invoiceId,
      props.landlordId,
      props.code,
      props.createdAt,
      props.updatedAt,
    );
  }
}
