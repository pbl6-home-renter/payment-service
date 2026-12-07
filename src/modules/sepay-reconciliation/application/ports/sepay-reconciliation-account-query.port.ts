import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export interface SepayReconciliationAccount {
  connectionId: Uuid;
  providerAccountId: Uuid;
  accountNumber: string;
  bankCode: string;
  createdAt: Date;
}

export interface SepayReconciliationAccountQueryPort {
  findEligible(
    now: Date,
    providerAccountId?: Uuid,
  ): Promise<SepayReconciliationAccount[]>;
}
