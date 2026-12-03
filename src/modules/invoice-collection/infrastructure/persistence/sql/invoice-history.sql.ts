// Receipt rows are allocations joined to their receipt, keyed by the receipt id so
// adjustment rows can point at it. Raw provider data is never selected.
const HISTORY_SOURCE = `
SELECT r.id, 'receipt' AS kind, e.amount, r.method::text AS method,
       NULL::uuid AS receipt_id, NULL::text AS reason, r.note, e.occurred_at
  FROM receipt_ledger_entries e
  JOIN money_receipts r ON r.id = e.receipt_id
 WHERE e.invoice_id = $1 AND e.kind = 'allocation'
UNION ALL
SELECT e.id, 'adjustment', e.amount, NULL, e.receipt_id, e.reason, NULL, e.occurred_at
  FROM receipt_ledger_entries e
 WHERE e.invoice_id = $1 AND e.kind = 'adjustment'
UNION ALL
SELECT f.id, 'refund', f.amount, NULL, NULL, f.reason, NULL, f.occurred_at
  FROM invoice_refunds f
 WHERE f.invoice_id = $1`;

/**
 * One history page of invoice `$1`, newest first, `$2` rows. With `afterPosition`,
 * only rows older than (`$3` timestamp, `$4` id) are returned.
 * The keyset value is rendered by Postgres with microseconds; JS Date would drop them.
 */
export function invoiceHistorySql(afterPosition: boolean): string {
  const keyset = afterPosition
    ? 'WHERE (h.occurred_at, h.id) < ($3::timestamptz, $4::uuid)'
    : '';
  return `
SELECT h.id, h.kind, h.amount::text AS amount, h.method, h.receipt_id, h.reason, h.note,
       to_char(h.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS occurred_at_text
  FROM (${HISTORY_SOURCE}) h
  ${keyset}
 ORDER BY h.occurred_at DESC, h.id DESC
 LIMIT $2`;
}
