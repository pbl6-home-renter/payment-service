import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PostgresErrorCode } from 'shared/infrastructure/database/postgres-error-code';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { LedgerEntry } from '../../domain/entities/ledger-entry.entity';
import { LedgerEntryKind } from '../../domain/enums/ledger-entry-kind.enum';
import { LedgerIdempotencyConflictException } from '../../domain/exceptions/ledger-idempotency-conflict.exception';
import { ReceiptAlreadyAllocatedException } from '../../domain/exceptions/receipt-already-allocated.exception';
import { LedgerEntryRepository } from '../../domain/repositories/ledger-entry.repository';
import {
  LEDGER_ENTRY_CONSTRAINTS,
  LedgerEntryTypeormEntity,
} from './ledger-entry.typeorm-entity';
import { LedgerEntryMapper } from './mappers/ledger-entry.mapper';

@Injectable()
export class TypeOrmLedgerEntryRepository implements LedgerEntryRepository {
  constructor(
    @InjectRepository(LedgerEntryTypeormEntity)
    private readonly repository: Repository<LedgerEntryTypeormEntity>,
  ) {}

  async append(
    entry: LedgerEntry,
    context?: TransactionContext,
  ): Promise<void> {
    try {
      await withTransaction(this.repository, context).insert(
        LedgerEntryMapper.toPersistence(entry),
      );
    } catch (error) {
      const constraint = uniqueViolationConstraint(error);
      if (constraint === LEDGER_ENTRY_CONSTRAINTS.RECEIPT_ALLOCATION) {
        throw new ReceiptAlreadyAllocatedException();
      }
      if (constraint === LEDGER_ENTRY_CONSTRAINTS.LANDLORD_IDEMPOTENCY) {
        throw new LedgerIdempotencyConflictException();
      }
      throw error;
    }
  }

  async findAllocationByReceipt(
    receiptId: Uuid,
    context?: TransactionContext,
  ): Promise<LedgerEntry | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { receiptId, kind: LedgerEntryKind.ALLOCATION },
    });
    return raw ? LedgerEntryMapper.toDomain(raw) : null;
  }

  async findAllocationByReceiptForUpdate(
    receiptId: Uuid,
    context: TransactionContext,
  ): Promise<LedgerEntry | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { receiptId, kind: LedgerEntryKind.ALLOCATION },
      lock: { mode: 'pessimistic_write' },
    });
    return raw ? LedgerEntryMapper.toDomain(raw) : null;
  }

  async sumEffectiveByReceipt(
    receiptId: Uuid,
    context?: TransactionContext,
  ): Promise<number> {
    return this.sumWhere('entry.receipt_id = :id', receiptId, context);
  }

  async sumEffectiveByInvoice(
    invoiceId: Uuid,
    context?: TransactionContext,
  ): Promise<number> {
    return this.sumWhere('entry.invoice_id = :id', invoiceId, context);
  }

  async findByLandlordIdempotencyKey(
    landlordId: Uuid,
    idempotencyKey: Uuid,
    context?: TransactionContext,
  ): Promise<LedgerEntry | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { landlordId, idempotencyKey },
    });
    return raw ? LedgerEntryMapper.toDomain(raw) : null;
  }

  private async sumWhere(
    condition: string,
    id: Uuid,
    context?: TransactionContext,
  ): Promise<number> {
    const row = await withTransaction(this.repository, context)
      .createQueryBuilder('entry')
      .select('COALESCE(SUM(entry.amount), 0)', 'total')
      .where(condition, { id })
      .getRawOne<{ total: string }>();
    return Number(row?.total ?? 0);
  }
}

function uniqueViolationConstraint(error: unknown): string | undefined {
  if (!(error instanceof QueryFailedError)) {
    return undefined;
  }
  const driverError = error.driverError as {
    code?: string;
    constraint?: string;
  };
  return driverError.code === PostgresErrorCode.UNIQUE_VIOLATION
    ? driverError.constraint
    : undefined;
}
