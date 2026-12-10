/**
 * Failure vocabulary written as `kind=` in operational logs. Each value points the
 * operator at one owner: SePay, the Payment database, RabbitMQ or a peer service.
 */
export enum PaymentFailureKind {
  SEPAY_RATE_LIMITED = 'sepay_rate_limited',
  SEPAY_UNAVAILABLE = 'sepay_unavailable',
  SEPAY_AUTH = 'sepay_auth',
  SEPAY_REJECTED = 'sepay_rejected',
  SEPAY_BAD_RESPONSE = 'sepay_bad_response',
  SEPAY_NOT_CONFIGURED = 'sepay_not_configured',
  DB_ERROR = 'db_error',
  BROKER_ERROR = 'broker_error',
  PEER_UNAVAILABLE = 'peer_unavailable',
  VALIDATION = 'validation',
  UNKNOWN = 'unknown',
}
