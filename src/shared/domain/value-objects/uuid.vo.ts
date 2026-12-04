import { randomUUID } from 'node:crypto';

export type Uuid = string & { _uuidBrand: undefined };

export const EMPTY_UUID = '00000000-0000-0000-0000-000000000000' as Uuid;
const MAX_UUID = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isNullUuid(uuid: Uuid | null | undefined): boolean {
  if (!uuid) {
    return true;
  }
  return uuid === EMPTY_UUID;
}

export function isValidUuid(
  uuid?: string | null,
  { allowNilAndMax = false }: { allowNilAndMax?: boolean } = {},
): uuid is Uuid {
  if (typeof uuid !== 'string') {
    return false;
  }
  return (
    UUID_PATTERN.test(uuid) ||
    (allowNilAndMax && (uuid === EMPTY_UUID || uuid.toLowerCase() === MAX_UUID))
  );
}

export function generateUuid(): Uuid {
  return randomUUID() as Uuid;
}
