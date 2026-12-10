import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { isValidUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { PaymentOpsCheckpoint } from '../../application/models/payment-ops-checkpoint.model';
import type { PaymentOpsSnapshot } from '../../application/models/payment-ops-snapshot.model';
import type { PaymentOpsSnapshotQueryPort } from '../../application/ports/payment-ops-snapshot-query.port';

interface ReceiptRow {
  needsReview: number;
  quarantined: number;
  oldestAt: Date | null;
}

interface OutboxRow {
  pending: number;
  failed: number;
  oldestPendingAt: Date | null;
}

type CheckpointRow = Omit<PaymentOpsCheckpoint, 'providerAccountId'> & {
  providerAccountId: string;
};

/** Read-only aggregates; never selects payloads, raw provider data or errors. */
@Injectable()
export class TypeOrmPaymentOpsSnapshotQuery implements PaymentOpsSnapshotQueryPort {
  constructor(private readonly database: DataSource) {}

  async read(now: Date): Promise<PaymentOpsSnapshot> {
    const [[receipts], [outbox], checkpoints] = await Promise.all([
      this.database.query<ReceiptRow[]>(
        `SELECT count(*) FILTER (WHERE status = 'needs_review')::int AS "needsReview",
                count(*) FILTER (WHERE status = 'quarantined')::int AS "quarantined",
                min(created_at) AS "oldestAt"
           FROM money_receipts
          WHERE status IN ('needs_review', 'quarantined') AND NOT is_deleted`,
      ),
      this.database.query<OutboxRow[]>(
        `SELECT count(*) FILTER (WHERE status IN ('PENDING', 'PROCESSING'))::int AS "pending",
                count(*) FILTER (WHERE status = 'FAILED')::int AS "failed",
                min(created_at) FILTER (WHERE status IN ('PENDING', 'PROCESSING')) AS "oldestPendingAt"
           FROM outbox_messages
          WHERE status IN ('PENDING', 'PROCESSING', 'FAILED')`,
      ),
      // Same eligibility as the reconciliation job, so retired accounts never alert.
      this.database.query<CheckpointRow[]>(
        `SELECT rc.provider_account_id AS "providerAccountId",
                rc.account_number AS "accountNumber",
                COALESCE(c.covered_through, rc.created_at) AS "coveredThrough"
           FROM receiving_connections rc
           LEFT JOIN sepay_reconciliation_checkpoints c
             ON c.provider_account_id = rc.provider_account_id
          WHERE rc.environment = 'sandbox' AND NOT rc.is_deleted
            AND (rc.status = 'active' OR (rc.status = 'monitored' AND rc.monitor_until > $1))
          ORDER BY rc.provider_account_id`,
        [now],
      ),
    ]);

    return {
      receiptsNeedsReview: receipts.needsReview,
      receiptsQuarantined: receipts.quarantined,
      oldestOpenReceiptAt: receipts.oldestAt,
      outboxPending: outbox.pending,
      outboxFailed: outbox.failed,
      oldestPendingOutboxAt: outbox.oldestPendingAt,
      checkpoints: checkpoints
        .filter((row) => isValidUuid(row.providerAccountId))
        .map((row) => ({
          ...row,
          providerAccountId: row.providerAccountId.toLowerCase() as Uuid,
        })),
    };
  }
}
