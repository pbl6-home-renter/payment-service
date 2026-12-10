import { QueryFailedError } from 'typeorm';
import { PeerServiceUnavailableException } from 'shared/application/http/peer-service.exception';
import { PeerService } from 'shared/application/http/peer-service.enum';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { DependencyUnavailableException } from 'modules/invoice-context/domain/exceptions/dependency-unavailable.exception';
import { PaymentFailureKind } from 'modules/payment-ops/domain/enums/payment-failure-kind.enum';
import { classifyPaymentFailure } from 'modules/payment-ops/infrastructure/logging/payment-failure.classifier';
import { SepayFailureKind } from 'modules/sepay-reconciliation/domain/enums/sepay-failure-kind.enum';
import { SepayTransactionsUnavailableException } from 'modules/sepay-reconciliation/domain/exceptions/sepay-transactions-unavailable.exception';

function socketError(code: string): Error {
  return Object.assign(new Error(`connect ${code} 10.0.0.5:5432`), { code });
}

describe('classifyPaymentFailure', () => {
  it.each([
    [SepayFailureKind.RATE_LIMITED, PaymentFailureKind.SEPAY_RATE_LIMITED],
    [SepayFailureKind.UNAVAILABLE, PaymentFailureKind.SEPAY_UNAVAILABLE],
    [SepayFailureKind.AUTH_REJECTED, PaymentFailureKind.SEPAY_AUTH],
    [SepayFailureKind.REQUEST_REJECTED, PaymentFailureKind.SEPAY_REJECTED],
    [SepayFailureKind.BAD_RESPONSE, PaymentFailureKind.SEPAY_BAD_RESPONSE],
    [SepayFailureKind.NOT_CONFIGURED, PaymentFailureKind.SEPAY_NOT_CONFIGURED],
  ])('maps SePay %s to %s', (kind, expected) => {
    expect(
      classifyPaymentFailure(new SepayTransactionsUnavailableException(kind)),
    ).toBe(expected);
  });

  it('separates database failures from provider failures', () => {
    expect(
      classifyPaymentFailure(
        new QueryFailedError('INSERT ...', ['secret-value'], new Error('x')),
      ),
    ).toBe(PaymentFailureKind.DB_ERROR);
    expect(classifyPaymentFailure(socketError('ECONNREFUSED'))).toBe(
      PaymentFailureKind.DB_ERROR,
    );
    expect(
      classifyPaymentFailure(
        Object.assign(new Error('admin shutdown'), { code: '57P01' }),
      ),
    ).toBe(PaymentFailureKind.DB_ERROR);
    expect(
      classifyPaymentFailure(new Error('Connection terminated unexpectedly')),
    ).toBe(PaymentFailureKind.DB_ERROR);
  });

  it('reports peer services and validation separately', () => {
    expect(classifyPaymentFailure(new DependencyUnavailableException())).toBe(
      PaymentFailureKind.PEER_UNAVAILABLE,
    );
    expect(
      classifyPaymentFailure(
        new PeerServiceUnavailableException(PeerService.TENANCY, 'timeout'),
      ),
    ).toBe(PaymentFailureKind.PEER_UNAVAILABLE);
    expect(classifyPaymentFailure(new ValidationException())).toBe(
      PaymentFailureKind.VALIDATION,
    );
  });

  it('falls back to unknown', () => {
    expect(classifyPaymentFailure(new Error('surprise'))).toBe(
      PaymentFailureKind.UNKNOWN,
    );
    expect(classifyPaymentFailure('not an error')).toBe(
      PaymentFailureKind.UNKNOWN,
    );
  });
});
