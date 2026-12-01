import { ReceivingConnection } from '../../../domain/entities/receiving-connection.entity';
import { BankAccount } from '../../../domain/value-objects/bank-account.vo';
import { ReceivingConnectionTypeormEntity } from '../receiving-connection.typeorm-entity';

export class ReceivingConnectionMapper {
  static toDomain(raw: ReceivingConnectionTypeormEntity): ReceivingConnection {
    return ReceivingConnection.reconstitute({
      id: raw.id,
      landlordId: raw.landlordId,
      environment: raw.environment,
      providerAccountId: raw.providerAccountId,
      bankAccount: BankAccount.create({
        bankCode: raw.bankCode,
        accountNumber: raw.accountNumber,
        accountName: raw.accountName,
      }),
      status: raw.status,
      monitorUntil: raw.monitorUntil,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
    });
  }

  static toPersistence(
    entity: ReceivingConnection,
  ): ReceivingConnectionTypeormEntity {
    const raw = new ReceivingConnectionTypeormEntity();
    raw.id = entity.id;
    raw.landlordId = entity.landlordId;
    raw.environment = entity.environment;
    raw.providerAccountId = entity.providerAccountId;
    raw.bankCode = entity.bankAccount.bankCode;
    raw.accountNumber = entity.bankAccount.accountNumber;
    raw.accountName = entity.bankAccount.accountName;
    raw.status = entity.status;
    raw.monitorUntil = entity.monitorUntil;
    raw.createdAt = entity.createdAt;
    raw.updatedAt = entity.updatedAt;
    raw.isDeleted = false;
    return raw;
  }
}
