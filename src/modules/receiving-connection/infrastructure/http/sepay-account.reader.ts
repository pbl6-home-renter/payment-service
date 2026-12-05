import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AxiosInstance, AxiosResponse } from 'axios';
import { isAxiosError } from 'axios';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { SepayConfig } from 'shared/infrastructure/config/sepay.config';
import { SepayAccount } from '../../application/models/sepay-account.model';
import { SepayAccountReader } from '../../application/ports/sepay-account.reader';
import { DependencyUnavailableException } from '../../domain/exceptions/dependency-unavailable.exception';
import { RECEIVING_CONNECTION_DI_TOKEN } from '../../receiving-connection.di-token';
import { SepayBankAccountDetailResponse } from './responses/sepay-bank-account-detail.response';
import { SepayBankAccountListResponse } from './responses/sepay-bank-account-list.response';
import { SepayBankAccountResponse } from './responses/sepay-bank-account.response';

const BANK_ACCOUNTS_PATH = '/v2/bank-accounts';
/** Largest page SePay documents for v2 lists. */
const PAGE_SIZE = 100;
/** `q` narrows results to a few accounts; more pages than this means something is wrong. */
const MAX_PAGES = 5;
const SUCCESS = 'success';

/**
 * SePay API v2 bank accounts adapter (P14-04a). Read-only: it never touches connections.
 * Logs carry HTTP status/error codes only — never the token, request URL (contains the
 * account number in `q`) or a full account number.
 */
@Injectable()
export class SepayHttpAccountReader implements SepayAccountReader {
  private readonly logger = new Logger(SepayHttpAccountReader.name);
  private readonly config: SepayConfig;

  constructor(
    @Inject(RECEIVING_CONNECTION_DI_TOKEN.SEPAY_HTTP)
    private readonly http: AxiosInstance,
    configService: ApiConfigService,
  ) {
    this.config = configService.sepay;
  }

  async findByBankAccount(
    bankCode: string,
    accountNumber: string,
  ): Promise<SepayAccount | null> {
    const wantedBank = normalizeBankCode(bankCode);
    const wantedNumber = normalizeAccountNumber(accountNumber);
    if (!wantedBank || !wantedNumber) {
      return null;
    }

    const matches: SepayAccount[] = [];
    for (let page = 1; ; page++) {
      if (page > MAX_PAGES) {
        this.logger.warn(`Bank account search exceeded ${MAX_PAGES} pages`);
        throw new DependencyUnavailableException();
      }
      const body = await this.request<SepayBankAccountListResponse>(
        BANK_ACCOUNTS_PATH,
        { q: wantedNumber, page, per_page: PAGE_SIZE },
      );
      if (body?.status !== SUCCESS || !Array.isArray(body.data)) {
        this.logger.warn('Bank account list has an unexpected shape');
        throw new DependencyUnavailableException();
      }
      for (const item of body.data) {
        const account = this.toAccount(item);
        if (
          account &&
          account.accountNumber === wantedNumber &&
          (account.bankCode === wantedBank ||
            account.bankShortName === wantedBank)
        ) {
          matches.push(account);
        }
      }
      if (body.meta?.pagination?.has_more !== true) {
        break;
      }
    }

    if (matches.length > 1) {
      // Same bank + number twice cannot be told apart safely; caller treats it as unavailable.
      this.logger.warn(`Bank account search matched ${matches.length} items`);
      return null;
    }
    return matches[0] ?? null;
  }

  async getById(providerAccountId: string): Promise<SepayAccount | null> {
    const id = providerAccountId?.trim();
    if (!id) {
      return null;
    }
    const body = await this.request<SepayBankAccountDetailResponse>(
      `${BANK_ACCOUNTS_PATH}/${encodeURIComponent(id)}`,
      undefined,
      true,
    );
    if (body === null) {
      return null;
    }
    const account =
      body?.status === SUCCESS && body.data ? this.toAccount(body.data) : null;
    if (!account) {
      this.logger.warn('Bank account detail has an unexpected shape');
      throw new DependencyUnavailableException();
    }
    return account;
  }

  /**
   * GET with timeout and bounded retries for transient failures. Returns `null` on 404 only
   * when `notFoundAsNull`; every other failure becomes `DependencyUnavailableException`.
   */
  private async request<T>(
    path: string,
    params?: Record<string, string | number>,
    notFoundAsNull = false,
  ): Promise<T | null> {
    if (!this.config.apiToken) {
      this.logger.error('SEPAY_SANDBOX_API_TOKEN is not configured');
      throw new DependencyUnavailableException();
    }

    for (let attempt = 0; ; attempt++) {
      let status: number | undefined;
      let retryAfterMs: number | undefined;
      let reason = 'unknown error';
      try {
        const response: AxiosResponse<T> = await this.http.get<T>(path, {
          params,
          timeout: this.config.timeoutMs,
          headers: { Authorization: `Bearer ${this.config.apiToken}` },
        });
        return response.data;
      } catch (error) {
        if (!isAxiosError(error)) {
          this.logger.warn('SePay request failed unexpectedly');
          throw new DependencyUnavailableException();
        }
        status = error.response?.status;
        reason = status ? `status ${status}` : (error.code ?? 'network error');
        if (status === 404 && notFoundAsNull) {
          return null;
        }
        if (status === 401 || status === 403) {
          this.logger.error(`SePay rejected the API token (${reason})`);
          throw new DependencyUnavailableException();
        }
        if (status === 429) {
          retryAfterMs = parseRetryAfterMs(error.response?.headers);
        }
      }

      const retryable = status === undefined || status === 429 || status >= 500;
      if (!retryable || attempt >= this.config.maxRetries) {
        this.logger.warn(
          `SePay request failed after ${attempt + 1} attempt(s) (${reason})`,
        );
        throw new DependencyUnavailableException();
      }
      if (
        retryAfterMs !== undefined &&
        retryAfterMs > this.config.maxRetryAfterMs
      ) {
        this.logger.warn(
          `SePay rate limited; Retry-After ${retryAfterMs}ms is too long`,
        );
        throw new DependencyUnavailableException();
      }
      await delay(retryAfterMs ?? this.config.retryDelayMs * 2 ** attempt);
    }
  }

  /** Normalizes one SePay item, or returns `null` (skipped) when a required field is invalid. */
  private toAccount(item: SepayBankAccountResponse): SepayAccount | null {
    const providerAccountId = text(item?.id);
    const bankCode = normalizeBankCode(
      item?.bank_code ?? item?.bank_short_name,
    );
    const accountNumber = normalizeAccountNumber(item?.account_number);
    const accountName = text(item?.account_holder_name);
    const active = toBoolean(item?.active);
    const vaOnly = toBoolean(item?.va_only);
    if (
      !providerAccountId ||
      !bankCode ||
      !accountNumber ||
      !accountName ||
      active === undefined ||
      vaOnly === undefined
    ) {
      this.logger.warn('Skipped a SePay bank account with missing fields');
      return null;
    }
    return {
      providerAccountId,
      bankCode,
      bankShortName: normalizeBankCode(item.bank_short_name) || bankCode,
      bankBin: text(item.bank_bin) || null,
      accountNumber,
      accountName,
      active,
      vaOnly,
    };
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeBankCode(value: unknown): string {
  return text(value).toUpperCase();
}

function normalizeAccountNumber(value: unknown): string {
  return text(value).replace(/\s+/g, '');
}

/** SePay documents `active` as 1/0 and `va_only` as boolean; accept both forms. */
function toBoolean(value: unknown): boolean | undefined {
  if (value === true || value === 1 || value === '1' || value === 'true') {
    return true;
  }
  if (value === false || value === 0 || value === '0' || value === 'false') {
    return false;
  }
  return undefined;
}

function parseRetryAfterMs(headers: unknown): number | undefined {
  const raw = (headers as Record<string, unknown> | undefined)?.['retry-after'];
  const seconds = Number(raw);
  return raw !== undefined && Number.isFinite(seconds) && seconds >= 0
    ? seconds * 1000
    : undefined;
}

function delay(ms: number): Promise<void> {
  return ms > 0
    ? new Promise((resolve) => setTimeout(resolve, ms))
    : Promise.resolve();
}
