/**
 * Collected and refunded sums of one invoice (`$1`). Subqueries keep both in one
 * statement, hence one snapshot.
 */
export const INVOICE_COLLECTION_TOTALS_SQL = `
SELECT
  (SELECT COALESCE(SUM(e.amount), 0) FROM receipt_ledger_entries e WHERE e.invoice_id = $1)::text AS collected,
  (SELECT COALESCE(SUM(f.amount), 0) FROM invoice_refunds f WHERE f.invoice_id = $1)::text AS refunded`;
