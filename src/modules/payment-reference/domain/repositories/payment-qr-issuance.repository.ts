import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PaymentQrIssuance } from '../entities/payment-qr-issuance.entity';

export interface PaymentQrIssuanceRepository {
  save(
    issuance: PaymentQrIssuance,
    context?: TransactionContext,
  ): Promise<void>;

  /** Receiving connections that ever appeared on a QR with this reference. */
  findConnectionIdsByReference(
    paymentReferenceId: Uuid,
    context?: TransactionContext,
  ): Promise<Uuid[]>;

  wasIssued(
    paymentReferenceId: Uuid,
    receivingConnectionId: Uuid,
    context?: TransactionContext,
  ): Promise<boolean>;
}
