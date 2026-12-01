import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { PaymentReference } from '../../domain/entities/payment-reference.entity';
import { PaymentCodeCollisionException } from '../../domain/exceptions/payment-code-collision.exception';
import { PaymentReferenceRepository } from '../../domain/repositories/payment-reference.repository';
import { PaymentCode } from '../../domain/value-objects/payment-code.vo';
import { PaymentReferenceMapper } from './mappers/payment-reference.mapper';
import { PaymentReferenceTypeormEntity } from './payment-reference.typeorm-entity';

@Injectable()
export class TypeOrmPaymentReferenceRepository implements PaymentReferenceRepository {
  constructor(
    @InjectRepository(PaymentReferenceTypeormEntity)
    private readonly repository: Repository<PaymentReferenceTypeormEntity>,
  ) {}

  async insertIfAbsent(
    reference: PaymentReference,
    context?: TransactionContext,
  ): Promise<PaymentReference> {
    const repository = withTransaction(this.repository, context);

    // ON CONFLICT DO NOTHING waits for a concurrent insert of the same invoice to
    // commit, so the read below sees the single winning reference.
    await repository
      .createQueryBuilder()
      .insert()
      .values(PaymentReferenceMapper.toPersistence(reference))
      .orIgnore()
      .execute();

    const stored = await repository.findOne({
      where: { invoiceId: reference.invoiceId },
    });
    if (!stored) {
      // Ignored for a reason other than the invoice: the code belongs to another invoice.
      throw new PaymentCodeCollisionException();
    }
    return PaymentReferenceMapper.toDomain(stored);
  }

  async findByInvoiceId(
    invoiceId: Uuid,
    context?: TransactionContext,
  ): Promise<PaymentReference | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { invoiceId },
    });
    return raw ? PaymentReferenceMapper.toDomain(raw) : null;
  }

  async findByCode(
    code: PaymentCode,
    context?: TransactionContext,
  ): Promise<PaymentReference | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { code: code.value },
    });
    return raw ? PaymentReferenceMapper.toDomain(raw) : null;
  }
}
