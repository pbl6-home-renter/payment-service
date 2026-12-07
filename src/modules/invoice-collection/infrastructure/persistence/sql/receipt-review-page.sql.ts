/** Projects the public review fields without reading the raw provider payload. */
export function receiptReviewPageSql(afterPosition: boolean): string {
  const keyset = afterPosition
    ? 'AND (r.occurred_at, r.id) < ($3::timestamptz, $4::uuid)'
    : '';
  return `
SELECT r.id, r.amount::text AS amount, r.content,
       COALESCE(r.bank_code, c.bank_code) AS "bankCode",
       to_char(r.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "occurredAt"
  FROM money_receipts r
  JOIN receiving_connections c ON c.id = r.receiving_connection_id
 WHERE r.landlord_id = $1 AND c.landlord_id = $1
   AND r.source = 'sepay' AND r.status = 'needs_review'
   AND NOT r.is_deleted AND NOT c.is_deleted
   AND NOT EXISTS (
     SELECT 1 FROM receipt_ledger_entries e
      WHERE e.receipt_id = r.id AND e.kind = 'allocation'
   )
   ${keyset}
 ORDER BY r.occurred_at DESC, r.id DESC
 LIMIT $2`;
}
