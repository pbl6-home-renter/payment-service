import { createHash } from 'node:crypto';
import {
  ageSeconds,
  fingerprint,
  formatOpsEvent,
} from 'modules/payment-ops/application/services/ops-event.formatter';

describe('formatOpsEvent', () => {
  it('writes grep-friendly key=value pairs and skips empty fields', () => {
    expect(
      formatOpsEvent('sepay.webhook.received', {
        outcome: 'stored',
        attempt: 2,
        retried: false,
        allocation: undefined,
        status: null,
      }),
    ).toBe(
      'event=sepay.webhook.received outcome=stored attempt=2 retried=false',
    );
  });

  it('quotes free text so a value cannot forge another field or line', () => {
    const line = formatOpsEvent('outbox.publish_failed', {
      reason: 'boom\nevent=fake kind=db_error',
    });
    expect(line).toBe(
      'event=outbox.publish_failed reason="boom event=fake kind=db_error"',
    );
    expect(line).not.toContain('\n');
  });

  it('truncates long free text', () => {
    const line = formatOpsEvent('x', { reason: 'a b'.repeat(200) });
    expect(line.length).toBeLessThan(220);
  });
});

describe('fingerprint', () => {
  it('matches the sha256 prefix operators can compute with sha256sum', () => {
    const expected = createHash('sha256').update('9001').digest('hex');
    expect(fingerprint(9001)).toBe(expected.slice(0, 12));
    expect(fingerprint('9001')).toBe(fingerprint(9001));
  });

  it('does not contain the original identifier', () => {
    expect(fingerprint('0123456789')).not.toContain('0123456789');
  });
});

describe('ageSeconds', () => {
  it('returns whole seconds, never negative, and null without a start', () => {
    const now = new Date('2026-12-10T00:00:10.900Z');
    expect(ageSeconds(new Date('2026-12-10T00:00:00Z'), now)).toBe(10);
    expect(ageSeconds(new Date('2026-12-10T00:01:00Z'), now)).toBe(0);
    expect(ageSeconds(null, now)).toBeNull();
  });
});
