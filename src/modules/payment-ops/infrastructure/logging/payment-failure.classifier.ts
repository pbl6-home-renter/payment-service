import { TypeORMError } from 'typeorm';
import { DomainException } from 'shared/domain/exceptions/domain.exception';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { SepayFailureKind } from 'modules/sepay-reconciliation/domain/enums/sepay-failure-kind.enum';
import { SepayTransactionsUnavailableException } from 'modules/sepay-reconciliation/domain/exceptions/sepay-transactions-unavailable.exception';
import { PaymentFailureKind } from '../../domain/enums/payment-failure-kind.enum';

const SEPAY_KINDS: Record<SepayFailureKind, PaymentFailureKind> = {
  [SepayFailureKind.RATE_LIMITED]: PaymentFailureKind.SEPAY_RATE_LIMITED,
  [SepayFailureKind.UNAVAILABLE]: PaymentFailureKind.SEPAY_UNAVAILABLE,
  [SepayFailureKind.AUTH_REJECTED]: PaymentFailureKind.SEPAY_AUTH,
  [SepayFailureKind.REQUEST_REJECTED]: PaymentFailureKind.SEPAY_REJECTED,
  [SepayFailureKind.BAD_RESPONSE]: PaymentFailureKind.SEPAY_BAD_RESPONSE,
  [SepayFailureKind.NOT_CONFIGURED]: PaymentFailureKind.SEPAY_NOT_CONFIGURED,
};

/** Socket errors raised by the PostgreSQL driver before TypeORM can wrap them. */
const DB_SOCKET_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
]);
/** SQLSTATE codes are five upper-case alphanumerics, e.g. 57P01 or 08006. */
const SQLSTATE = /^[0-9A-Z]{5}$/;

/**
 * Maps an error to the operational failure kind without reading its message, which
 * can contain query parameters or payment data.
 */
export function classifyPaymentFailure(error: unknown): PaymentFailureKind {
  if (error instanceof SepayTransactionsUnavailableException) {
    return SEPAY_KINDS[error.kind];
  }
  if (error instanceof TypeORMError) return PaymentFailureKind.DB_ERROR;
  if (error instanceof ValidationException)
    return PaymentFailureKind.VALIDATION;
  // Peer services (Tenancy) fail closed with a 503 domain exception.
  if (error instanceof DomainException && error.statusCode === 503) {
    return PaymentFailureKind.PEER_UNAVAILABLE;
  }
  if (isDatabaseDriverError(error)) return PaymentFailureKind.DB_ERROR;
  return PaymentFailureKind.UNKNOWN;
}

function isDatabaseDriverError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as Error & { code?: unknown }).code;
  if (
    typeof code === 'string' &&
    (DB_SOCKET_CODES.has(code) || SQLSTATE.test(code))
  ) {
    return true;
  }
  return /connection terminated|timeout exceeded when trying to connect/i.test(
    error.message,
  );
}
