const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1_000;

/** SePay timestamps without an offset use Vietnam local time. */
export function parseSepayTransactionTime(value?: string): Date | null {
  const timestamp = value?.trim().replace(' ', 'T');
  if (!timestamp || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(timestamp)) {
    return null;
  }
  // Comparing to the input rejects invalid dates that JavaScript rolls forward.
  const wallTime = new Date(`${timestamp}Z`);
  if (
    !Number.isFinite(wallTime.getTime()) ||
    wallTime.toISOString().slice(0, 19) !== timestamp
  ) {
    return null;
  }
  return new Date(wallTime.getTime() - VIETNAM_OFFSET_MS);
}

export function formatSepayTransactionTime(date: Date): string {
  return new Date(date.getTime() + VIETNAM_OFFSET_MS)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');
}
