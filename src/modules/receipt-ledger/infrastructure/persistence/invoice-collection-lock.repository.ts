import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { InvoiceCollectionLock } from '../../domain/entities/invoice-collection-lock.entity';
import { InvoiceCollectionState } from '../../domain/enums/invoice-collection-state.enum';
import { InvoiceCollectionLockRepository } from '../../domain/repositories/invoice-collection-lock.repository';
import { InvoiceCollectionLockTypeormEntity } from './invoice-collection-lock.typeorm-entity';
import { InvoiceCollectionLockMapper } from './mappers/invoice-collection-lock.mapper';

@Injectable()
export class TypeOrmInvoiceCollectionLockRepository implements InvoiceCollectionLockRepository {
  constructor(
    @InjectRepository(InvoiceCollectionLockTypeormEntity)
    private readonly repository: Repository<InvoiceCollectionLockTypeormEntity>,
  ) {}

  async getOrCreateForUpdate(
    invoiceId: Uuid,
    landlordId: Uuid,
    context: TransactionContext,
  ): Promise<InvoiceCollectionLock> {
    const repository = withTransaction(this.repository, context);

    await repository
      .createQueryBuilder()
      .insert()
      .values(
        InvoiceCollectionLockMapper.toPersistence(
          InvoiceCollectionLock.open(invoiceId, landlordId),
        ),
      )
      .orIgnore()
      .execute();

    const raw = await repository.findOneOrFail({
      where: { invoiceId },
      lock: { mode: 'pessimistic_write' },
    });
    return InvoiceCollectionLockMapper.toDomain(raw);
  }

  async findByInvoiceId(
    invoiceId: Uuid,
    context?: TransactionContext,
  ): Promise<InvoiceCollectionLock | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { invoiceId },
    });
    return raw ? InvoiceCollectionLockMapper.toDomain(raw) : null;
  }

  async findPendingVoidsOlderThan(
    olderThan: Date,
    limit: number,
  ): Promise<InvoiceCollectionLock[]> {
    const rows = await this.repository.find({
      where: {
        state: InvoiceCollectionState.VOID_PENDING,
        updatedAt: LessThan(olderThan),
      },
      order: { updatedAt: 'ASC', id: 'ASC' },
      take: limit,
    });
    return rows.map((row) => InvoiceCollectionLockMapper.toDomain(row));
  }

  async save(
    lock: InvoiceCollectionLock,
    context?: TransactionContext,
  ): Promise<void> {
    await withTransaction(this.repository, context).save(
      InvoiceCollectionLockMapper.toPersistence(lock),
    );
  }
}
