import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { PaymentQrIssuance } from '../../domain/entities/payment-qr-issuance.entity';
import { PaymentQrIssuanceRepository } from '../../domain/repositories/payment-qr-issuance.repository';
import { PaymentQrIssuanceMapper } from './mappers/payment-qr-issuance.mapper';
import { PaymentQrIssuanceTypeormEntity } from './payment-qr-issuance.typeorm-entity';

@Injectable()
export class TypeOrmPaymentQrIssuanceRepository implements PaymentQrIssuanceRepository {
  constructor(
    @InjectRepository(PaymentQrIssuanceTypeormEntity)
    private readonly repository: Repository<PaymentQrIssuanceTypeormEntity>,
  ) {}

  async save(
    issuance: PaymentQrIssuance,
    context?: TransactionContext,
  ): Promise<void> {
    await withTransaction(this.repository, context).insert(
      PaymentQrIssuanceMapper.toPersistence(issuance),
    );
  }

  async findConnectionIdsByReference(
    paymentReferenceId: Uuid,
    context?: TransactionContext,
  ): Promise<Uuid[]> {
    const rows = await withTransaction(this.repository, context)
      .createQueryBuilder('issuance')
      .select('DISTINCT issuance.receiving_connection_id', 'connectionId')
      .where('issuance.payment_reference_id = :paymentReferenceId', {
        paymentReferenceId,
      })
      .getRawMany<{ connectionId: Uuid }>();
    return rows.map((row) => row.connectionId);
  }

  async wasIssued(
    paymentReferenceId: Uuid,
    receivingConnectionId: Uuid,
    context?: TransactionContext,
  ): Promise<boolean> {
    return withTransaction(this.repository, context).exists({
      where: { paymentReferenceId, receivingConnectionId },
    });
  }
}
