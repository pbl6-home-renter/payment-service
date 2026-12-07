import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { MoneyReceipt } from '../../domain/entities/money-receipt.entity';
import { MoneyReceiptStatus } from '../../domain/enums/money-receipt-status.enum';
import { SepaySourceKey } from '../../domain/value-objects/sepay-source-key.vo';
import {
  MoneyReceiptInsertResult,
  MoneyReceiptRepository,
} from '../../domain/repositories/money-receipt.repository';
import { MoneyReceiptMapper } from './mappers/money-receipt.mapper';
import { MoneyReceiptSepayIdentityTypeormEntity } from './money-receipt-sepay-identity.typeorm-entity';
import { MoneyReceiptTypeormEntity } from './money-receipt.typeorm-entity';

@Injectable()
export class TypeOrmMoneyReceiptRepository implements MoneyReceiptRepository {
  constructor(
    @InjectRepository(MoneyReceiptTypeormEntity)
    private readonly repository: Repository<MoneyReceiptTypeormEntity>,
  ) {}

  async insertOnce(
    receipt: MoneyReceipt,
    context?: TransactionContext,
  ): Promise<MoneyReceiptInsertResult> {
    const repository = withTransaction(this.repository, context);

    // ON CONFLICT DO NOTHING keeps the transaction usable on a replay and waits for a
    // concurrent insert of the same source to commit before reading it back.
    await repository
      .createQueryBuilder()
      .insert()
      .values(
        MoneyReceiptMapper.toPersistence(
          receipt,
        ) as QueryDeepPartialEntity<MoneyReceiptTypeormEntity>,
      )
      .orIgnore()
      .execute();

    const stored = await repository.findOne({
      where: sourceIdentity(receipt),
    });
    if (!stored) {
      throw new Error(
        `Money receipt "${receipt.id}" was neither inserted nor found by its source identity`,
      );
    }
    return {
      receipt: MoneyReceiptMapper.toDomain(stored),
      inserted: stored.id === receipt.id,
    };
  }

  async save(
    receipt: MoneyReceipt,
    context?: TransactionContext,
  ): Promise<void> {
    await withTransaction(this.repository, context).save(
      MoneyReceiptMapper.toPersistence(receipt),
    );
  }

  async findById(
    id: Uuid,
    context?: TransactionContext,
  ): Promise<MoneyReceipt | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { id, isDeleted: false },
    });
    return raw ? MoneyReceiptMapper.toDomain(raw) : null;
  }

  async findByIdForUpdate(
    id: Uuid,
    context: TransactionContext,
  ): Promise<MoneyReceipt | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { id, isDeleted: false },
      lock: { mode: 'pessimistic_write' },
    });
    return raw ? MoneyReceiptMapper.toDomain(raw) : null;
  }

  async findBySourceKey(
    sourceKey: SepaySourceKey,
    context?: TransactionContext,
  ): Promise<MoneyReceipt | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { sourceKey: sourceKey.value },
    });
    return raw ? MoneyReceiptMapper.toDomain(raw) : null;
  }

  async findByProviderTransactionId(
    providerTransactionId: string,
    context?: TransactionContext,
  ): Promise<MoneyReceipt | null> {
    const repository = withTransaction(this.repository, context);
    const raw = await repository.findOne({
      where: { providerTransactionId },
    });
    if (raw) return MoneyReceiptMapper.toDomain(raw);

    const alias = await repository.manager
      .getRepository(MoneyReceiptSepayIdentityTypeormEntity)
      .findOne({
        where: { providerTransactionId },
        relations: { receipt: true },
      });
    return alias ? MoneyReceiptMapper.toDomain(alias.receipt) : null;
  }

  async lockSepayIdentity(
    providerTransactionId: string,
    context: TransactionContext,
  ): Promise<void> {
    await withTransaction(this.repository, context).query(
      "SELECT pg_advisory_xact_lock(hashtextextended('sepay-transaction:' || $1::text, 0))",
      [providerTransactionId],
    );
  }

  async recordSepayIdentity(
    receiptId: Uuid,
    providerTransactionId: string,
    context: TransactionContext,
  ): Promise<void> {
    await withTransaction(this.repository, context)
      .manager.getRepository(MoneyReceiptSepayIdentityTypeormEntity)
      .insert({ receiptId, providerTransactionId });
  }

  async findByLandlordIdempotencyKey(
    landlordId: Uuid,
    idempotencyKey: Uuid,
    context?: TransactionContext,
  ): Promise<MoneyReceipt | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { landlordId, idempotencyKey },
    });
    return raw ? MoneyReceiptMapper.toDomain(raw) : null;
  }

  async findHeldForInvoiceForUpdate(
    invoiceId: Uuid,
    context: TransactionContext,
  ): Promise<MoneyReceipt[]> {
    const rows = await withTransaction(this.repository, context).find({
      where: {
        candidateInvoiceId: invoiceId,
        status: MoneyReceiptStatus.NEEDS_REVIEW,
      },
      order: { occurredAt: 'ASC', id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    return rows.map((row) => MoneyReceiptMapper.toDomain(row));
  }
}

/** The unique key that identifies the same incoming money on a replay. */
function sourceIdentity(
  receipt: MoneyReceipt,
): FindOptionsWhere<MoneyReceiptTypeormEntity>[] {
  if (receipt.isManual()) {
    return [
      {
        landlordId: receipt.landlordId as Uuid,
        idempotencyKey: receipt.idempotency?.key,
      },
    ];
  }
  const identities: FindOptionsWhere<MoneyReceiptTypeormEntity>[] = [];
  if (receipt.sourceKey) {
    identities.push({ sourceKey: receipt.sourceKey.value });
  }
  if (receipt.providerTransactionId) {
    identities.push({ providerTransactionId: receipt.providerTransactionId });
  }
  return identities;
}
