import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import type { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { SepayFailureKind } from 'modules/sepay-reconciliation/domain/enums/sepay-failure-kind.enum';
import { SepayTransactionsUnavailableException } from 'modules/sepay-reconciliation/domain/exceptions/sepay-transactions-unavailable.exception';
import { SepayHttpTransactionReader } from 'modules/sepay-reconciliation/infrastructure/http/sepay-http-transaction.reader';

const window = {
  from: new Date('2026-12-01T00:00:00Z'),
  through: new Date('2026-12-01T01:00:00Z'),
};

function rateLimited(config: InternalAxiosRequestConfig, retryAfter: string) {
  return new AxiosError('Rate limited', 'ERR_BAD_REQUEST', config, undefined, {
    config,
    status: 429,
    statusText: 'Too Many Requests',
    headers: { 'retry-after': retryAfter },
    data: {},
  });
}

function config(
  maxRetryAfterMs: number,
  apiBaseUrl = 'https://userapi-sandbox.sepay.vn',
) {
  return {
    sepay: {
      apiBaseUrl,
      apiToken: 'sandbox-fixture',
      timeoutMs: 20,
      maxRetries: 2,
      retryDelayMs: 0,
      maxRetryAfterMs,
    },
  } as ApiConfigService;
}

describe('SePay transaction API retry policy', () => {
  it.each(['10', new Date(Date.now() + 60_000).toUTCString()])(
    'leaves a Retry-After beyond the configured cap for the next cycle (%s)',
    async (retryAfter) => {
      const adapter = jest.fn(async (request: InternalAxiosRequestConfig) => {
        throw rateLimited(request, retryAfter);
      });
      const reader = new SepayHttpTransactionReader(
        axios.create({ adapter }),
        config(2_000),
      );
      await expect(
        reader.readPage(generateUuid(), window, 1),
      ).rejects.toBeInstanceOf(SepayTransactionsUnavailableException);
      expect(adapter).toHaveBeenCalledTimes(1);
    },
  );

  it('waits for Retry-After before attempting the request again', async () => {
    let firstAttempt = 0;
    const adapter = jest.fn(async (request: InternalAxiosRequestConfig) => {
      if (!firstAttempt) {
        firstAttempt = Date.now();
        throw rateLimited(request, '1');
      }
      expect(Date.now() - firstAttempt).toBeGreaterThanOrEqual(950);
      return {
        config: request,
        status: 200,
        statusText: 'OK',
        headers: {},
        data: {
          status: 'success',
          data: [],
          meta: {
            pagination: {
              current_page: 1,
              last_page: 1,
              total: 0,
              has_more: false,
            },
          },
        },
      };
    });
    const reader = new SepayHttpTransactionReader(
      axios.create({ adapter }),
      config(1_000),
    );
    await expect(
      reader.readPage(generateUuid(), window, 1),
    ).resolves.toMatchObject({ total: 0, hasMore: false });
    expect(adapter).toHaveBeenCalledTimes(2);
  });

  it('rejects a non-sandbox origin before sending a request', async () => {
    const adapter = jest.fn();
    const reader = new SepayHttpTransactionReader(
      axios.create({ adapter }),
      config(1_000, 'https://userapi.sepay.vn'),
    );
    await expect(
      reader.readPage(generateUuid(), window, 1),
    ).rejects.toBeInstanceOf(SepayTransactionsUnavailableException);
    expect(adapter).not.toHaveBeenCalled();
  });
});

describe('SePay transaction API failure kinds (P14-08c)', () => {
  function httpError(config: InternalAxiosRequestConfig, status?: number) {
    return new AxiosError(
      'failed',
      status === undefined ? 'ECONNABORTED' : 'ERR_BAD_RESPONSE',
      config,
      undefined,
      status === undefined
        ? undefined
        : { config, status, statusText: '', headers: {}, data: {} },
    );
  }

  it.each([
    [429, SepayFailureKind.RATE_LIMITED],
    [503, SepayFailureKind.UNAVAILABLE],
    [undefined, SepayFailureKind.UNAVAILABLE],
    [401, SepayFailureKind.AUTH_REJECTED],
    [403, SepayFailureKind.AUTH_REJECTED],
    [400, SepayFailureKind.REQUEST_REJECTED],
  ])('tags HTTP %s as %s after retries', async (status, kind) => {
    const adapter = jest.fn(async (request: InternalAxiosRequestConfig) => {
      throw httpError(request, status);
    });
    const reader = new SepayHttpTransactionReader(
      axios.create({ adapter }),
      config(1_000),
    );
    await expect(
      reader.readPage(generateUuid(), window, 1),
    ).rejects.toMatchObject({
      kind,
    });
  });

  it('tags malformed pagination as a bad response', async () => {
    const adapter = jest.fn(async (request: InternalAxiosRequestConfig) => ({
      config: request,
      status: 200,
      statusText: 'OK',
      headers: {},
      data: { status: 'success', data: [] },
    }));
    const reader = new SepayHttpTransactionReader(
      axios.create({ adapter }),
      config(1_000),
    );
    await expect(
      reader.readPage(generateUuid(), window, 1),
    ).rejects.toMatchObject({
      kind: SepayFailureKind.BAD_RESPONSE,
    });
  });

  it('tags missing configuration before sending a request', async () => {
    const reader = new SepayHttpTransactionReader(
      axios.create({ adapter: jest.fn() }),
      config(1_000, 'https://userapi.sepay.vn'),
    );
    await expect(
      reader.readPage(generateUuid(), window, 1),
    ).rejects.toMatchObject({
      kind: SepayFailureKind.NOT_CONFIGURED,
    });
  });
});
