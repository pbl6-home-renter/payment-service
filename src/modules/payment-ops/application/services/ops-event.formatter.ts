import { createHash } from 'node:crypto';

export type OpsFieldValue = string | number | boolean | null | undefined;

const PLAIN_VALUE = /^[\w.:@/*+-]{1,120}$/;
const MAX_TEXT_LENGTH = 200;
const FINGERPRINT_LENGTH = 12;

/**
 * Formats one operational log line as `event=<name> key=value ...` so it can be
 * filtered with grep. Never pass raw payloads, secrets or full account numbers.
 */
export function formatOpsEvent(
  event: string,
  fields: Record<string, OpsFieldValue> = {},
): string {
  const parts = [`event=${event}`];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    parts.push(`${key}=${formatValue(value)}`);
  }
  return parts.join(' ');
}

/**
 * Short, stable fingerprint of a provider identifier. Operators get the same value
 * with `printf '%s' <id> | sha256sum | cut -c1-12`.
 */
export function fingerprint(value: string | number): string {
  return createHash('sha256')
    .update(String(value))
    .digest('hex')
    .slice(0, FINGERPRINT_LENGTH);
}

/** Whole seconds elapsed since `since`, or null when there is nothing to measure. */
export function ageSeconds(since: Date | null, now: Date): number | null {
  return since === null
    ? null
    : Math.max(0, Math.floor((now.getTime() - since.getTime()) / 1_000));
}

function formatValue(value: string | number | boolean): string {
  const text = String(value);
  if (PLAIN_VALUE.test(text)) return text;
  // Quote free text and keep it on one line so a value cannot forge another field.
  return JSON.stringify(text.replace(/\s+/g, ' ').slice(0, MAX_TEXT_LENGTH));
}
