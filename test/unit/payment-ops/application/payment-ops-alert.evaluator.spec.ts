import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { PaymentOpsSnapshot } from 'modules/payment-ops/application/models/payment-ops-snapshot.model';
import type { PaymentOpsThresholds } from 'modules/payment-ops/application/models/payment-ops-thresholds.model';
import { evaluatePaymentOpsAlerts } from 'modules/payment-ops/application/services/payment-ops-alert.evaluator';
import { PaymentOpsAlert } from 'modules/payment-ops/domain/enums/payment-ops-alert.enum';

const MINUTE_MS = 60_000;
const now = new Date('2026-12-10T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);
const providerAccountId = '5f0c7a52-3f7e-4f3b-9d55-0b6a3c1e2f10' as Uuid;

const thresholds: PaymentOpsThresholds = {
  reviewMaxAgeMs: 24 * 60 * MINUTE_MS,
  reviewSpike: 10,
  outboxMaxAgeMs: 10 * MINUTE_MS,
  checkpointMaxLagMs: 30 * MINUTE_MS,
  checkCheckpoints: true,
};

function snapshot(
  overrides: Partial<PaymentOpsSnapshot> = {},
): PaymentOpsSnapshot {
  return {
    receiptsNeedsReview: 0,
    receiptsQuarantined: 0,
    oldestOpenReceiptAt: null,
    outboxPending: 0,
    outboxFailed: 0,
    oldestPendingOutboxAt: null,
    checkpoints: [
      {
        providerAccountId,
        accountNumber: '0123456789',
        coveredThrough: ago(2 * MINUTE_MS),
      },
    ],
    ...overrides,
  };
}

const alerts = (...args: Parameters<typeof evaluatePaymentOpsAlerts>) =>
  evaluatePaymentOpsAlerts(...args).map(({ alert }) => alert);

describe('evaluatePaymentOpsAlerts', () => {
  it('stays quiet for a healthy snapshot', () => {
    expect(alerts(snapshot(), thresholds, now, 0)).toEqual([]);
  });

  it('flags a review queue whose oldest receipt is too old', () => {
    const [finding] = evaluatePaymentOpsAlerts(
      snapshot({
        receiptsNeedsReview: 2,
        receiptsQuarantined: 1,
        oldestOpenReceiptAt: ago(25 * 60 * MINUTE_MS),
      }),
      thresholds,
      now,
    );
    expect(finding).toEqual({
      alert: PaymentOpsAlert.REVIEW_STALE,
      fields: { open: 3, oldest_age_s: 25 * 60 * 60 },
    });
  });

  it('flags a sudden review spike only against a previous check', () => {
    const busy = snapshot({
      receiptsNeedsReview: 12,
      oldestOpenReceiptAt: ago(MINUTE_MS),
    });
    expect(alerts(busy, thresholds, now)).toEqual([]);
    expect(alerts(busy, thresholds, now, 3)).toEqual([]);
    expect(alerts(busy, thresholds, now, 2)).toEqual([
      PaymentOpsAlert.REVIEW_SPIKE,
    ]);
  });

  it('flags stale pending outbox and any FAILED message', () => {
    expect(
      alerts(
        snapshot({
          outboxPending: 4,
          oldestPendingOutboxAt: ago(11 * MINUTE_MS),
          outboxFailed: 1,
        }),
        thresholds,
        now,
      ),
    ).toEqual([PaymentOpsAlert.OUTBOX_STALE, PaymentOpsAlert.OUTBOX_FAILED]);
    expect(
      alerts(
        snapshot({
          outboxPending: 4,
          oldestPendingOutboxAt: ago(9 * MINUTE_MS),
        }),
        thresholds,
        now,
      ),
    ).toEqual([]);
  });

  it('flags a lagging checkpoint with a masked account number', () => {
    const lagging = snapshot({
      checkpoints: [
        {
          providerAccountId,
          accountNumber: '0123456789',
          coveredThrough: ago(45 * MINUTE_MS),
        },
      ],
    });
    const findings = evaluatePaymentOpsAlerts(lagging, thresholds, now);
    expect(findings).toEqual([
      {
        alert: PaymentOpsAlert.CHECKPOINT_LAG,
        fields: {
          provider_account: providerAccountId,
          account: '******6789',
          lag_s: 45 * 60,
        },
      },
    ]);
    expect(JSON.stringify(findings)).not.toContain('0123456789');
    expect(
      alerts(lagging, { ...thresholds, checkCheckpoints: false }, now),
    ).toEqual([]);
  });
});
