import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  In,
  LessThanOrEqual,
  MoreThan,
  Not,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { PostgresErrorCode } from 'shared/infrastructure/database/postgres-error-code';
import { withTransaction } from 'shared/infrastructure/database/transaction/typeorm-transaction-context';
import { ReceivingConnection } from '../../domain/entities/receiving-connection.entity';
import { PaymentEnvironment } from '../../domain/enums/payment-environment.enum';
import { ReceivingConnectionStatus } from '../../domain/enums/receiving-connection-status.enum';
import { PaymentAccountAlreadyAssignedException } from '../../domain/exceptions/payment-account-already-assigned.exception';
import { ReceivingConnectionConcurrentChangeException } from '../../domain/exceptions/receiving-connection-concurrent-change.exception';
import { ReceivingConnectionRepository } from '../../domain/repositories/receiving-connection.repository';
import { BankCode } from '../../domain/value-objects/bank-code.vo';
import { ReceivingConnectionMapper } from './mappers/receiving-connection.mapper';
import {
  RECEIVING_CONNECTION_CONSTRAINTS,
  ReceivingConnectionTypeormEntity,
} from './receiving-connection.typeorm-entity';

@Injectable()
export class TypeOrmReceivingConnectionRepository implements ReceivingConnectionRepository {
  constructor(
    @InjectRepository(ReceivingConnectionTypeormEntity)
    private readonly repository: Repository<ReceivingConnectionTypeormEntity>,
  ) {}

  async save(
    connection: ReceivingConnection,
    context?: TransactionContext,
  ): Promise<void> {
    try {
      await withTransaction(this.repository, context).save(
        ReceivingConnectionMapper.toPersistence(connection),
      );
    } catch (error) {
      switch (uniqueViolationConstraint(error)) {
        case RECEIVING_CONNECTION_CONSTRAINTS.TRACKED_ACCOUNT:
          throw new PaymentAccountAlreadyAssignedException();
        case RECEIVING_CONNECTION_CONSTRAINTS.ACTIVE_LANDLORD:
          throw new ReceivingConnectionConcurrentChangeException();
        default:
          throw error;
      }
    }
  }

  async findById(
    id: Uuid,
    context?: TransactionContext,
  ): Promise<ReceivingConnection | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { id, isDeleted: false },
    });
    return raw ? ReceivingConnectionMapper.toDomain(raw) : null;
  }

  async findActiveByLandlord(
    landlordId: Uuid,
  ): Promise<ReceivingConnection | null> {
    const raw = await this.repository.findOne({
      where: { landlordId, status: ReceivingConnectionStatus.ACTIVE },
    });
    return raw ? ReceivingConnectionMapper.toDomain(raw) : null;
  }

  async lockByLandlord(
    landlordId: Uuid,
    context: TransactionContext,
  ): Promise<void> {
    await withTransaction(this.repository, context).query(
      "SELECT pg_advisory_xact_lock(hashtextextended('receiving-account:' || $1::uuid::text, 0))",
      [landlordId],
    );
  }

  async findActiveByLandlordForUpdate(
    landlordId: Uuid,
    context: TransactionContext,
  ): Promise<ReceivingConnection | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: { landlordId, status: ReceivingConnectionStatus.ACTIVE },
      lock: { mode: 'pessimistic_write' },
    });
    return raw ? ReceivingConnectionMapper.toDomain(raw) : null;
  }

  async findTrackedByProviderAccount(
    environment: PaymentEnvironment,
    providerAccountId: string,
    context?: TransactionContext,
  ): Promise<ReceivingConnection | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: [
        {
          environment,
          providerAccountId,
          status: ReceivingConnectionStatus.ACTIVE,
        },
        {
          environment,
          providerAccountId,
          status: ReceivingConnectionStatus.MONITORED,
        },
      ],
    });
    return raw ? ReceivingConnectionMapper.toDomain(raw) : null;
  }

  async findMatchableByBankAccount(
    environment: PaymentEnvironment,
    bankCode: BankCode,
    accountNumber: string,
    now: Date,
    context: TransactionContext,
  ): Promise<ReceivingConnection[]> {
    const account = {
      environment,
      bankCode: In(bankCode.equivalentValues()),
      accountNumber,
      isDeleted: false,
    };
    const rows = await withTransaction(this.repository, context).find({
      where: [
        { ...account, status: ReceivingConnectionStatus.ACTIVE },
        {
          ...account,
          status: ReceivingConnectionStatus.MONITORED,
          monitorUntil: MoreThan(now),
        },
      ],
      take: 2,
    });
    return rows.map(ReceivingConnectionMapper.toDomain);
  }

  existsAssignedToAnotherLandlord(
    environment: PaymentEnvironment,
    providerAccountId: string,
    landlordId: Uuid,
    context: TransactionContext,
  ): Promise<boolean> {
    return withTransaction(this.repository, context).existsBy({
      environment,
      providerAccountId,
      landlordId: Not(landlordId),
    });
  }

  async findMonitoredByLandlordAndProviderAccount(
    landlordId: Uuid,
    environment: PaymentEnvironment,
    providerAccountId: string,
    context?: TransactionContext,
  ): Promise<ReceivingConnection | null> {
    const raw = await withTransaction(this.repository, context).findOne({
      where: {
        landlordId,
        environment,
        providerAccountId,
        status: ReceivingConnectionStatus.MONITORED,
      },
    });
    return raw ? ReceivingConnectionMapper.toDomain(raw) : null;
  }

  async findMonitoredDueForClosing(
    now: Date,
    limit: number,
  ): Promise<ReceivingConnection[]> {
    const rows = await this.repository.find({
      where: {
        status: ReceivingConnectionStatus.MONITORED,
        monitorUntil: LessThanOrEqual(now),
      },
      order: { monitorUntil: 'ASC', id: 'ASC' },
      take: limit,
    });
    return rows.map((row) => ReceivingConnectionMapper.toDomain(row));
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
