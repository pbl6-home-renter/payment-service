import { setTimeout as delay } from 'node:timers/promises';
import { Inject, Injectable } from '@nestjs/common';
import { isAxiosError, type AxiosInstance } from 'axios';
import { isValidUuid, type Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { VndAmount } from 'modules/money-receipt/domain/value-objects/vnd-amount.vo';
import {
  formatSepayTransactionTime,
  parseSepayTransactionTime,
} from 'modules/sepay-webhook/application/services/sepay-transaction-time';
import type {
  SepayApiV2Transfer,
  SepayTransactionPage,
  SepayTransactionReaderPort,
  SepayTransferWindow,
} from '../../application/ports/sepay-transaction-reader.port';
import { SepayFailureKind } from '../../domain/enums/sepay-failure-kind.enum';
import { SepayTransactionsUnavailableException } from '../../domain/exceptions/sepay-transactions-unavailable.exception';
import { SEPAY_RECONCILIATION_DI_TOKEN } from '../../sepay-reconciliation.di-token';
import type {
  SepayTransactionListResponse,
  SepayTransactionResponse,
} from './responses/sepay-transaction-list.response';

const PAGE_SIZE = 100;
const SANDBOX_ORIGIN = 'https://userapi-sandbox.sepay.vn';

@Injectable()
export class SepayHttpTransactionReader implements SepayTransactionReaderPort {
  constructor(
    @Inject(SEPAY_RECONCILIATION_DI_TOKEN.HTTP)
    private readonly http: AxiosInstance,
    private readonly config: ApiConfigService,
  ) {}

  async readPage(
    providerAccountId: Uuid,
    window: SepayTransferWindow,
    page: number,
  ): Promise<SepayTransactionPage> {
    const response = await this.request({
      bank_account_id: providerAccountId,
      transfer_type: 'in',
      transaction_date_from: formatSepayTransactionTime(window.from),
      transaction_date_to: formatSepayTransactionTime(window.through),
      transaction_date_sort: 'asc',
      per_page: PAGE_SIZE,
      page,
    });
    const pagination = response?.meta?.pagination;
    if (
      response?.status !== 'success' ||
      !Array.isArray(response.data) ||
      !pagination ||
      pagination.current_page !== page ||
      !Number.isSafeInteger(pagination.total) ||
      pagination.total < 0 ||
      !Number.isSafeInteger(pagination.last_page) ||
      pagination.last_page !==
        Math.max(1, Math.ceil(pagination.total / PAGE_SIZE)) ||
      page > pagination.last_page ||
      pagination.has_more !== page < pagination.last_page ||
      response.data.length > PAGE_SIZE ||
      (pagination.has_more && response.data.length === 0)
    ) {
      throw new SepayTransactionsUnavailableException(
        SepayFailureKind.BAD_RESPONSE,
        'SePay returned invalid pagination metadata',
      );
    }

    const ids: Uuid[] = [];
    const transfers: SepayApiV2Transfer[] = [];
    for (const item of response.data) {
      const id = uuid(item?.id);
      if (
        !id ||
        (item.transfer_type !== 'in' && item.transfer_type !== 'out')
      ) {
        throw new SepayTransactionsUnavailableException(
          SepayFailureKind.BAD_RESPONSE,
          'SePay returned an invalid transaction identity or direction',
        );
      }
      ids.push(id);
      if (item.transfer_type === 'in') {
        transfers.push(normalizeTransfer(id, item, window));
      }
    }
    return {
      ids,
      transfers,
      total: pagination.total,
      hasMore: pagination.has_more,
    };
  }

  private async request(
    params: Record<string, string | number>,
  ): Promise<SepayTransactionListResponse> {
    const {
      apiBaseUrl,
      apiToken,
      timeoutMs,
      maxRetries,
      retryDelayMs,
      maxRetryAfterMs,
    } = this.config.sepay;
    if (
      apiBaseUrl.replace(/\/$/, '') !== SANDBOX_ORIGIN ||
      !apiToken ||
      apiToken === 'replace_with_sandbox_token' ||
      !Number.isSafeInteger(maxRetries) ||
      maxRetries < 0 ||
      !Number.isFinite(timeoutMs) ||
      timeoutMs <= 0 ||
      !Number.isFinite(retryDelayMs) ||
      retryDelayMs < 0 ||
      !Number.isFinite(maxRetryAfterMs) ||
      maxRetryAfterMs < 0
    ) {
      throw new SepayTransactionsUnavailableException(
        SepayFailureKind.NOT_CONFIGURED,
        'SePay transaction client is not configured',
      );
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const response = await this.http.get<SepayTransactionListResponse>(
          '/v2/transactions',
          {
            params,
            timeout: timeoutMs,
            headers: { Authorization: `Bearer ${apiToken}` },
          },
        );
        return response.data;
      } catch (error) {
        if (!isAxiosError(error))
          throw new SepayTransactionsUnavailableException(
            SepayFailureKind.UNAVAILABLE,
          );
        const status = error.response?.status;
        const retryable =
          status === undefined || status === 429 || status >= 500;
        const retryAfter = retryAfterMs(error.response?.headers['retry-after']);
        if (
          !retryable ||
          attempt >= maxRetries ||
          (retryAfter !== undefined && retryAfter > maxRetryAfterMs)
        ) {
          throw new SepayTransactionsUnavailableException(failureKind(status));
        }
        await delay(retryAfter ?? retryDelayMs * 2 ** attempt);
      }
    }
  }
}

function normalizeTransfer(
  id: Uuid,
  item: SepayTransactionResponse,
  window: SepayTransferWindow,
): SepayApiV2Transfer {
  if (
    typeof item.amount_in !== 'number' ||
    !Number.isSafeInteger(item.amount_in) ||
    item.amount_in <= 0
  ) {
    throw new SepayTransactionsUnavailableException(
      SepayFailureKind.BAD_RESPONSE,
      'SePay returned an invalid incoming amount',
    );
  }
  const rawDate = text(item.transaction_date);
  const occurredAt = parseSepayTransactionTime(rawDate ?? undefined);
  if (occurredAt && (occurredAt < window.from || occurredAt > window.through)) {
    throw new SepayTransactionsUnavailableException(
      SepayFailureKind.BAD_RESPONSE,
      'SePay returned a transaction outside the requested window',
    );
  }
  const rawReference =
    typeof item.reference_number === 'string'
      ? item.reference_number.trim()
      : null;
  const reference = text(rawReference);
  const accountNumber = text(item.account_number)?.replace(/\s+/g, '') ?? '';
  const code = text(item.code)?.toUpperCase() ?? '';
  return {
    providerTransactionId: id,
    providerAccountId: uuid(item.bank_account_id),
    accountNumber: /^\d{1,50}$/.test(accountNumber) ? accountNumber : null,
    bankReference: reference === rawReference ? reference : null,
    amount: VndAmount.of(item.amount_in),
    occurredAt,
    paymentCode: /^[A-Z0-9_-]{1,50}$/.test(code) ? code : null,
    auditData: {
      source: 'api-v2',
      bankAccountId: text(item.bank_account_id),
      accountNumber: text(item.account_number),
      gateway: text(item.bank_brand_name),
      referenceCode: reference,
      transactionDate: rawDate,
      content: text(item.transaction_content),
      code: text(item.code),
    },
  };
}

function uuid(value: unknown): Uuid | null {
  return typeof value === 'string' && isValidUuid(value)
    ? (value.toLowerCase() as Uuid)
    : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string'
    ? Buffer.from(value.replaceAll('\0', '')).toString('utf8').trim() || null
    : null;
}

function failureKind(status: number | undefined): SepayFailureKind {
  if (status === undefined || status >= 500)
    return SepayFailureKind.UNAVAILABLE;
  if (status === 429) return SepayFailureKind.RATE_LIMITED;
  if (status === 401 || status === 403) return SepayFailureKind.AUTH_REJECTED;
  return SepayFailureKind.REQUEST_REJECTED;
}

function retryAfterMs(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
    return value * 1_000;
  if (typeof value !== 'string') return undefined;
  const header = value.trim();
  if (/^\d+$/.test(header)) return Number(header) * 1_000;
  const date = Date.parse(header);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}
