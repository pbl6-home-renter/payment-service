import { validateSync } from 'class-validator';
import { IsOffsetDateTime } from 'modules/invoice-collection/presentation/http/validators/is-offset-date-time.decorator';

class Probe {
  @IsOffsetDateTime()
  occurredAt: unknown;
}

function isValid(value: unknown): boolean {
  const probe = new Probe();
  probe.occurredAt = value;
  return validateSync(probe).length === 0;
}

describe('IsOffsetDateTime', () => {
  it.each([
    '2026-12-02T02:00:00Z',
    '2026-12-02T02:00:00.000Z',
    '2026-12-02T09:00:00+07:00',
  ])('accepts %s', (value) => {
    expect(isValid(value)).toBe(true);
  });

  it.each([
    ['without offset', '2026-12-02T02:00:00'],
    ['date only', '2026-12-02'],
    ['non-existent day', '2026-02-30T00:00:00Z'],
    ['space separator', '2026-12-02 02:00:00Z'],
    ['local format', '02/12/2026'],
    ['epoch number', 1796090400000],
    ['missing', undefined],
  ])('rejects %s', (_label, value) => {
    expect(isValid(value)).toBe(false);
  });
});
