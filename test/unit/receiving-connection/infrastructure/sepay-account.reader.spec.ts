import { Logger } from '@nestjs/common';
import { AxiosError, AxiosHeaders, AxiosInstance } from 'axios';
import { readFileSync } from 'fs';
import { join } from 'path';
import { DependencyUnavailableException } from 'modules/receiving-connection/domain/exceptions/dependency-unavailable.exception';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { SepayConfig } from 'shared/infrastructure/config/sepay.config';
import { SepayHttpAccountReader } from 'modules/receiving-connection/infrastructure/http/sepay-account.reader';

const TOKEN = 'test-token-not-real';

function fixture(name: string): Record<string, any> {
  return JSON.parse(
    readFileSync(join(__dirname, 'fixtures', `${name}.json`), 'utf8'),
  );
}

function ok(data: unknown) {
  return { data, status: 200, statusText: 'OK', headers: {}, config: {} };
}

function httpError(status?: number, headers: Record<string, string> = {}) {
  const config = { headers: new AxiosHeaders() };
  if (status === undefined) {
    return new AxiosError('timeout of 5000ms exceeded', 'ECONNABORTED', config);
  }
  return new AxiosError(
    `Request failed with status code ${status}`,
    'ERR_BAD_RESPONSE',
    config,
    undefined,
    { status, statusText: '', headers, config, data: {} },
  );
}

const config: SepayConfig = {
  apiBaseUrl: 'https://userapi-sandbox.sepay.vn',
  apiToken: TOKEN,
  timeoutMs: 5000,
  maxRetries: 2,
  retryDelayMs: 0,
  maxRetryAfterMs: 2000,
};

describe('SepayHttpAccountReader', () => {
  let get: jest.Mock;
  let reader: SepayHttpAccountReader;
  let logs: string[];

  function create(overrides: Partial<SepayConfig> = {}) {
    reader = new SepayHttpAccountReader(
      { get } as unknown as AxiosInstance,
      { sepay: { ...config, ...overrides } } as ApiConfigService,
    );
  }

  beforeEach(() => {
    get = jest.fn();
    logs = [];
    for (const level of ['log', 'warn', 'error'] as const) {
      jest
        .spyOn(Logger.prototype, level)
        .mockImplementation((...args: unknown[]) => {
          logs.push(args.map(String).join(' '));
        });
    }
    create();
  });

  afterEach(() => jest.restoreAllMocks());

  describe('findByBankAccount', () => {
    it('searches by account number with the bearer token and maps the match', async () => {
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.page1')));
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.page2')));

      const account = await reader.findByBankAccount('acb ', ' 0000 001234');

      expect(get).toHaveBeenNthCalledWith(1, '/v2/bank-accounts', {
        params: { q: '0000001234', page: 1, per_page: 100 },
        timeout: 5000,
        headers: { Authorization: `Bearer ${TOKEN}` },
      });
      expect(account).toEqual({
        providerAccountId: '11111111-1111-4111-8111-111111111111',
        bankCode: 'ACB',
        bankShortName: 'ACB',
        bankBin: '970416',
        accountNumber: '0000001234',
        accountName: 'NGUYEN VAN A',
        active: true,
        vaOnly: false,
      });
    });

    it('does not treat a longer number containing the query as a match', async () => {
      // Page 1 also holds MB 10000001234, which `q` (LIKE) would return for 0000001234.
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.page1')));
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.page2')));

      await expect(
        reader.findByBankAccount('MB', '0000001234'),
      ).resolves.toBeNull();
    });

    it('returns null for the right number at the wrong bank', async () => {
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.page1')));
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.page2')));

      await expect(
        reader.findByBankAccount('VCB', '0000001234'),
      ).resolves.toBeNull();
    });

    it('matches on the SePay short name too and reports va-only accounts', async () => {
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.page1')));
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.page2')));

      const account = await reader.findByBankAccount(
        'vietcombank',
        '0000005678',
      );

      expect(account).toMatchObject({ bankCode: 'VCB', vaOnly: true });
    });

    it('follows pagination until has_more is false', async () => {
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.page1')));
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.page2')));

      const account = await reader.findByBankAccount('MB', '0000009999');

      expect(get).toHaveBeenCalledTimes(2);
      expect(get.mock.calls[1][1].params.page).toBe(2);
      expect(account).toMatchObject({
        providerAccountId: '44444444-4444-4444-8444-444444444444',
        active: false,
        vaOnly: false,
      });
    });

    it('returns null on an empty page', async () => {
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.empty')));

      await expect(
        reader.findByBankAccount('ACB', '0000001234'),
      ).resolves.toBeNull();
      expect(get).toHaveBeenCalledTimes(1);
    });

    it('returns null without calling SePay for blank input', async () => {
      await expect(reader.findByBankAccount(' ', '123')).resolves.toBeNull();
      expect(get).not.toHaveBeenCalled();
    });

    it('returns null when the same bank account appears twice', async () => {
      const page = fixture('bank-accounts.empty');
      const item = fixture('bank-accounts.page1').data[0];
      page.data = [
        item,
        { ...item, id: '55555555-5555-4555-8555-555555555555' },
      ];
      get.mockResolvedValueOnce(ok(page));

      await expect(
        reader.findByBankAccount('ACB', '0000001234'),
      ).resolves.toBeNull();
    });

    it('skips items with missing fields instead of failing the list', async () => {
      const page = fixture('bank-accounts.page1');
      page.meta.pagination.has_more = false;
      delete page.data[0].va_only;
      get.mockResolvedValue(ok(page));

      await expect(
        reader.findByBankAccount('ACB', '0000001234'),
      ).resolves.toBeNull();
      await expect(
        reader.findByBankAccount('MB', '10000001234'),
      ).resolves.toMatchObject({ bankCode: 'MB' });
    });

    it.each([
      ['an error status', { status: 'error', data: [] }],
      ['data that is not a list', { status: 'success', data: {} }],
      ['an empty body', ''],
    ])('fails closed on %s', async (_, body) => {
      get.mockResolvedValueOnce(ok(body));

      await expect(
        reader.findByBankAccount('ACB', '0000001234'),
      ).rejects.toBeInstanceOf(DependencyUnavailableException);
    });

    it('stops after the page limit', async () => {
      get.mockResolvedValue(ok(fixture('bank-accounts.page1')));

      await expect(
        reader.findByBankAccount('ACB', '0000001234'),
      ).rejects.toBeInstanceOf(DependencyUnavailableException);
      expect(get).toHaveBeenCalledTimes(5);
    });
  });

  describe('retries and errors', () => {
    it.each([
      ['a timeout', undefined],
      ['429', 429],
      ['500', 500],
      ['503', 503],
    ])('retries %s and then succeeds', async (_, status) => {
      get.mockRejectedValueOnce(httpError(status));
      get.mockResolvedValueOnce(ok(fixture('bank-accounts.empty')));

      await expect(
        reader.findByBankAccount('ACB', '0000001234'),
      ).resolves.toBeNull();
      expect(get).toHaveBeenCalledTimes(2);
    });

    it('gives up after the configured retries with DEPENDENCY_UNAVAILABLE', async () => {
      get.mockRejectedValue(httpError(502));

      const error = await reader
        .findByBankAccount('ACB', '0000001234')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(DependencyUnavailableException);
      expect(error).toMatchObject({
        statusCode: 503,
        code: 'DEPENDENCY_UNAVAILABLE',
      });
      expect(get).toHaveBeenCalledTimes(3);
    });

    it.each([401, 403, 400])('does not retry %s', async (status) => {
      get.mockRejectedValue(httpError(status));

      await expect(
        reader.findByBankAccount('ACB', '0000001234'),
      ).rejects.toBeInstanceOf(DependencyUnavailableException);
      expect(get).toHaveBeenCalledTimes(1);
    });

    it('fails at once when Retry-After is longer than allowed', async () => {
      get.mockRejectedValue(httpError(429, { 'retry-after': '30' }));

      await expect(
        reader.findByBankAccount('ACB', '0000001234'),
      ).rejects.toBeInstanceOf(DependencyUnavailableException);
      expect(get).toHaveBeenCalledTimes(1);
    });

    it('waits for a short Retry-After before retrying', async () => {
      jest.useFakeTimers();
      try {
        get.mockRejectedValueOnce(httpError(429, { 'retry-after': '1' }));
        get.mockResolvedValueOnce(ok(fixture('bank-accounts.empty')));

        const pending = reader.findByBankAccount('ACB', '0000001234');
        await jest.advanceTimersByTimeAsync(999);
        expect(get).toHaveBeenCalledTimes(1);
        await jest.advanceTimersByTimeAsync(1);

        await expect(pending).resolves.toBeNull();
        expect(get).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('fails without calling SePay when the token is not configured', async () => {
      create({ apiToken: '' });

      await expect(
        reader.findByBankAccount('ACB', '0000001234'),
      ).rejects.toBeInstanceOf(DependencyUnavailableException);
      expect(get).not.toHaveBeenCalled();
    });

    it('never logs the token or a full account number', async () => {
      get.mockRejectedValue(httpError(401));
      await reader.findByBankAccount('ACB', '0000001234').catch(() => null);
      get.mockRejectedValue(httpError(500));
      await reader.findByBankAccount('ACB', '0000001234').catch(() => null);
      const broken = fixture('bank-accounts.page1');
      delete broken.data[0].account_holder_name;
      broken.meta.pagination.has_more = false;
      get.mockResolvedValue(ok(broken));
      await reader.findByBankAccount('ACB', '0000001234');

      expect(logs.length).toBeGreaterThan(0);
      for (const line of logs) {
        expect(line).not.toContain(TOKEN);
        expect(line).not.toContain('0000001234');
      }
    });
  });

  describe('getById', () => {
    it('reads the detail endpoint and maps the account', async () => {
      get.mockResolvedValueOnce(
        ok({
          status: 'success',
          data: fixture('bank-accounts.page1').data[2],
        }),
      );

      const account = await reader.getById(
        '33333333-3333-4333-8333-333333333333',
      );

      expect(get.mock.calls[0][0]).toBe(
        '/v2/bank-accounts/33333333-3333-4333-8333-333333333333',
      );
      expect(account).toMatchObject({
        bankCode: 'MB',
        bankShortName: 'MBBANK',
        active: false,
      });
    });

    it('returns null when SePay answers 404', async () => {
      get.mockRejectedValueOnce(httpError(404));

      await expect(reader.getById('missing')).resolves.toBeNull();
      expect(get).toHaveBeenCalledTimes(1);
    });

    it('fails closed on an unexpected detail payload', async () => {
      get.mockResolvedValueOnce(ok({ status: 'success', data: { id: 'x' } }));

      await expect(reader.getById('x')).rejects.toBeInstanceOf(
        DependencyUnavailableException,
      );
    });
  });
});
