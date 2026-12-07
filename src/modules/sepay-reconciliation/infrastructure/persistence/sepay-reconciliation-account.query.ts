import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { isValidUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import type {
  SepayReconciliationAccount,
  SepayReconciliationAccountQueryPort,
} from '../../application/ports/sepay-reconciliation-account-query.port';

type SepayReconciliationAccountRow = Omit<
  SepayReconciliationAccount,
  'providerAccountId'
> & { providerAccountId: string };

@Injectable()
export class TypeOrmSepayReconciliationAccountQuery implements SepayReconciliationAccountQueryPort {
  constructor(private readonly database: DataSource) {}

  async findEligible(
    now: Date,
    providerAccountId?: Uuid,
  ): Promise<SepayReconciliationAccount[]> {
    const accounts = await this.database.query<SepayReconciliationAccountRow[]>(
      `SELECT id AS "connectionId", provider_account_id AS "providerAccountId",
              account_number AS "accountNumber", bank_code AS "bankCode", created_at AS "createdAt"
         FROM receiving_connections
        WHERE environment = 'sandbox' AND NOT is_deleted
          AND (status = 'active' OR (status = 'monitored' AND monitor_until > $1))
          ${providerAccountId === undefined ? '' : 'AND provider_account_id = $2'}
        ORDER BY provider_account_id`,
      providerAccountId === undefined ? [now] : [now, providerAccountId],
    );
    return accounts.filter((account): account is SepayReconciliationAccount =>
      isValidUuid(account.providerAccountId),
    );
  }
}
