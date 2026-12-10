import type { SepayReconciliationAccount } from '../../ports/sepay-reconciliation-account-query.port';

/** An account whose scan failed this cycle; its checkpoint did not advance. */
export interface SepayReconciliationFailure {
  account: SepayReconciliationAccount;
  error: unknown;
}
