/** Aggregate each side before joining: multiple receipts and refunds must not multiply each other. */
export const INVOICE_COLLECTION_BATCH_TOTALS_SQL = `
WITH requested AS (
  SELECT DISTINCT unnest($1::uuid[]) AS invoice_id
), ledger AS (
  SELECT invoice_id, SUM(amount) AS amount
  FROM receipt_ledger_entries
  WHERE invoice_id = ANY($1::uuid[])
  GROUP BY invoice_id
), refunds AS (
  SELECT invoice_id, SUM(amount) AS amount
  FROM invoice_refunds
  WHERE invoice_id = ANY($1::uuid[])
  GROUP BY invoice_id
)
SELECT requested.invoice_id AS "invoiceId",
       COALESCE(ledger.amount, 0)::text AS "collectedAmount",
       COALESCE(refunds.amount, 0)::text AS "refundedAmount"
FROM requested
LEFT JOIN ledger USING (invoice_id)
LEFT JOIN refunds USING (invoice_id)
ORDER BY requested.invoice_id`;

/** Find the most recent transition to fully collected, only if still fully collected. */
export const INVOICE_COLLECTION_BATCH_SETTLEMENT_SQL = `
WITH totals AS (${INVOICE_COLLECTION_BATCH_TOTALS_SQL}),
requested_values AS (
  SELECT * FROM unnest($1::uuid[], $2::numeric[]) AS v(invoice_id, face_value)
), balances AS (
  SELECT entry.invoice_id, entry.occurred_at, entry.amount, value.face_value,
    SUM(entry.amount) OVER (
      PARTITION BY entry.invoice_id ORDER BY entry.occurred_at, entry.id ROWS UNBOUNDED PRECEDING
    ) AS balance
  FROM receipt_ledger_entries entry
  JOIN requested_values value ON value.invoice_id = entry.invoice_id
), settled AS (
  SELECT invoice_id, MAX(occurred_at) AS settled_at
  FROM balances
  WHERE face_value > 0 AND balance >= face_value AND balance - amount < face_value
  GROUP BY invoice_id
)
SELECT totals.*,
  CASE WHEN totals."collectedAmount"::numeric >= value.face_value
    THEN to_char(settled.settled_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  END AS "paidAt"
FROM totals
JOIN requested_values value ON value.invoice_id = totals."invoiceId"
LEFT JOIN settled ON settled.invoice_id = value.invoice_id
ORDER BY totals."invoiceId"`;
