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
