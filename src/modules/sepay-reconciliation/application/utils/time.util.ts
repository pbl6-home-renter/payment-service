export const SECOND_MS = 1_000;

export function roundDownToSecond(time: number): number {
  return Math.floor(time / SECOND_MS) * SECOND_MS;
}
