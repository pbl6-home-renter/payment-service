import type { SepayReconciliationFailure } from './sepay-reconciliation-failure';

export interface SepayTransactionsReconcileResult {
  scannedAccounts: number;
  failedAccounts: number;
  failures: SepayReconciliationFailure[];
}
