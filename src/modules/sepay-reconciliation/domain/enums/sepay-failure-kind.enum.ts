/** Why the SePay transaction API could not be used; drives the operator's next step. */
export enum SepayFailureKind {
  /** HTTP 429, or Retry-After longer than the allowed wait. */
  RATE_LIMITED = 'rate_limited',
  /** HTTP 5xx, timeout or network error. */
  UNAVAILABLE = 'unavailable',
  /** HTTP 401/403: the sandbox API token was rejected. */
  AUTH_REJECTED = 'auth_rejected',
  /** Any other HTTP 4xx. */
  REQUEST_REJECTED = 'request_rejected',
  /** The response did not match the documented shape. */
  BAD_RESPONSE = 'bad_response',
  /** Base URL, token or retry settings are missing or invalid. */
  NOT_CONFIGURED = 'not_configured',
}
