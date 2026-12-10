import type { PaymentOpsSnapshot } from '../models/payment-ops-snapshot.model';

export interface PaymentOpsSnapshotQueryPort {
  read(now: Date): Promise<PaymentOpsSnapshot>;
}
