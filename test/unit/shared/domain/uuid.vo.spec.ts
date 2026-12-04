import { EMPTY_UUID, isValidUuid } from 'shared/domain/value-objects/uuid.vo';

describe('isValidUuid', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('accepts UUIDv%i', (version) => {
    expect(isValidUuid(`0193d469-792d-${version}b36-af09-1c2c77d08c4b`)).toBe(
      true,
    );
  });

  it.each([
    undefined,
    null,
    '0193d469-792d-9b36-af09-1c2c77d08c4b',
    '0193d469-792d-8b36-7f09-1c2c77d08c4b',
  ])('rejects invalid UUID %s', (uuid) => {
    expect(isValidUuid(uuid)).toBe(false);
  });

  it.each([EMPTY_UUID, 'FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF'])(
    'accepts special UUID %s only with explicit opt-in',
    (uuid) => {
      expect(isValidUuid(uuid)).toBe(false);
      expect(isValidUuid(uuid, { allowNilAndMax: true })).toBe(true);
    },
  );
});
