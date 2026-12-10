import { createHmac } from 'node:crypto';
import {
  Logger,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { SepayWebhookAuthGuard } from 'modules/sepay-webhook/presentation/http/guards/sepay-webhook-auth.guard';

const secret = 'unit-webhook-secret';

function context(headers: Record<string, string>, body = Buffer.from('{}')) {
  const request = {
    body,
    get: (name: string) => headers[name.toLowerCase()],
  };
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function signed(timestamp: number, body: Buffer, key = secret) {
  const digest = createHmac('sha256', key)
    .update(`${timestamp}.`)
    .update(body)
    .digest('hex');
  return {
    'x-sepay-signature': `sha256=${digest}`,
    'x-sepay-timestamp': String(timestamp),
  };
}

describe('SepayWebhookAuthGuard logging', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  const now = () => Math.floor(Date.now() / 1000);
  const body = Buffer.from('{"accountNumber":"0123456789"}');

  it.each([
    ['missing_headers', () => context({}, body)],
    ['expired_timestamp', () => context(signed(now() - 3_600, body), body)],
    ['bad_signature', () => context(signed(now(), body, 'wrong'), body)],
  ])('logs %s without header values or body', (reason, build) => {
    const guard = new SepayWebhookAuthGuard(secret);
    expect(() => guard.canActivate(build())).toThrow(UnauthorizedException);

    const line = warn.mock.calls.map(([value]) => String(value)).join('\n');
    expect(line).toMatch(
      new RegExp(`^event=sepay\\.webhook\\.auth_failed reason=${reason}`),
    );
    expect(line).not.toContain('sha256=');
    expect(line).not.toContain('0123456789');
  });

  it('accepts a valid signature without logging', () => {
    const guard = new SepayWebhookAuthGuard(secret);
    expect(guard.canActivate(context(signed(now(), body), body))).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });
});
