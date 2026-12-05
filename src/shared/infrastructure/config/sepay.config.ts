export interface SepayConfig {
  /** Origin without `/v2`, e.g. `https://userapi-sandbox.sepay.vn`. */
  apiBaseUrl: string;
  /** Bearer token from API Access; empty means not configured. Full company access: never log. */
  apiToken: string;
  /** Per-attempt timeout of SePay API calls. */
  timeoutMs: number;
  /** Extra attempts after the first for network errors, timeouts, 429 and 5xx. */
  maxRetries: number;
  /** Backoff before retry n is `retryDelayMs * 2^(n-1)`. */
  retryDelayMs: number;
  /** A 429 asking to wait longer than this fails at once instead of blocking the caller. */
  maxRetryAfterMs: number;
}
