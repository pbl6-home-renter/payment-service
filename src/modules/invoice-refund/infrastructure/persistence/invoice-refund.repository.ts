import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { InvoiceRefund } from '../../domain/entities/invoice-refund.entity';
import {
  InvoiceRefundInsertResult,
  InvoiceRefundRepository,
} from '../../domain/repositories/invoice-refund.repository';
import { InvoiceRefundTypeormEntity } from './invoice-refund.typeorm-entity';
import { InvoiceRefundMapper } from './mappers/invoice-refund.mapper';

@Injectable()
export class TypeOrmInvoiceRefundRepository implements InvoiceRefundRepository {
  constructor(
    @InjectRepository(InvoiceRefundTypeormEntity)
    private readonly repository: Repository<InvoiceRefundTypeormEntity>,
  ) {}

  async insertOnce(
    refund: InvoiceRefund,
    context?: TransactionContext,
  ): Promise<InvoiceRefundInsertResult> {
    const repository = withTransaction(this.repository, context);

    await repository
      .createQueryBuilder()
      .insert()
      .values(InvoiceRefundMapper.toPersistence(refund))
      .orIgnore()
      .execute();

    const stored = await repository.findOneOrFail({
      where: {
        landlordId: refund.landlordId,
        idempotencyKey: refund.idempotency.key,
      },
    });
    return {
      refund: InvoiceRefundMapper.toDomain(stored),
      inserted: stored.id === refund.id,
    };
  }

  async findByLandlordIdempotencyKey(
    landlordId: Uuid,
    idempotencyKey: Uuid,
    context?: TransactionContext,
  ): Promise<InvoiceRefund | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { landlordId, idempotencyKey },
    });
    return raw ? InvoiceRefundMapper.toDomain(raw) : null;
  }

  async sumByInvoice(
    invoiceId: Uuid,
    context?: TransactionContext,
  ): Promise<number> {
    const row = await withTransaction(this.repository, context)
      .createQueryBuilder('refund')
      .select('COALESCE(SUM(refund.amount), 0)', 'total')
      .where('refund.invoice_id = :invoiceId', { invoiceId })
      .getRawOne<{ total: string }>();
    return Number(row?.total ?? 0);
  }
}
