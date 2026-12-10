import { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';
import { PaymentOpsAlert } from '../../domain/enums/payment-ops-alert.enum';
import type { PaymentOpsAlertFinding } from '../models/payment-ops-alert-finding.model';
import type { PaymentOpsSnapshot } from '../models/payment-ops-snapshot.model';
import type { PaymentOpsThresholds } from '../models/payment-ops-thresholds.model';
import { ageSeconds } from './ops-event.formatter';

/**
 * Compares a snapshot with the thresholds. `previousOpenReceipts` is the open review
 * count from the previous check, if any, and is used to detect a sudden spike.
 */
export function evaluatePaymentOpsAlerts(
  snapshot: PaymentOpsSnapshot,
  thresholds: PaymentOpsThresholds,
  now: Date,
  previousOpenReceipts?: number,
): PaymentOpsAlertFinding[] {
  const findings: PaymentOpsAlertFinding[] = [];
  const openReceipts =
    snapshot.receiptsNeedsReview + snapshot.receiptsQuarantined;

  const reviewAge = ageSeconds(snapshot.oldestOpenReceiptAt, now);
  if (reviewAge !== null && reviewAge * 1_000 > thresholds.reviewMaxAgeMs) {
    findings.push({
      alert: PaymentOpsAlert.REVIEW_STALE,
      fields: { open: openReceipts, oldest_age_s: reviewAge },
    });
  }

  if (
    previousOpenReceipts !== undefined &&
    openReceipts - previousOpenReceipts >= thresholds.reviewSpike
  ) {
    findings.push({
      alert: PaymentOpsAlert.REVIEW_SPIKE,
      fields: { open: openReceipts, previous: previousOpenReceipts },
    });
  }

  const outboxAge = ageSeconds(snapshot.oldestPendingOutboxAt, now);
  if (outboxAge !== null && outboxAge * 1_000 > thresholds.outboxMaxAgeMs) {
    findings.push({
      alert: PaymentOpsAlert.OUTBOX_STALE,
      fields: { pending: snapshot.outboxPending, oldest_age_s: outboxAge },
    });
  }

  if (snapshot.outboxFailed > 0) {
    findings.push({
      alert: PaymentOpsAlert.OUTBOX_FAILED,
      fields: { failed: snapshot.outboxFailed },
    });
  }

  if (thresholds.checkCheckpoints) {
    for (const checkpoint of snapshot.checkpoints) {
      const lag = ageSeconds(checkpoint.coveredThrough, now) ?? 0;
      if (lag * 1_000 > thresholds.checkpointMaxLagMs) {
        findings.push({
          alert: PaymentOpsAlert.CHECKPOINT_LAG,
          fields: {
            provider_account: checkpoint.providerAccountId,
            account: BankAccount.mask(checkpoint.accountNumber),
            lag_s: lag,
          },
        });
      }
    }
  }

  return findings;
}
