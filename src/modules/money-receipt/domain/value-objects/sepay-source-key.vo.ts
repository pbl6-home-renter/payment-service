import { ValidationException } from 'shared/domain/exceptions/validation.exception';

const PREFIX = 'sepay';

/**
 * Identity of one SePay transaction shared by the webhook and API v2, so both
 * channels store it once. Assumed `(providerAccountId, bankReference)` per P14-01;
 * change only this class if the PoC proves another key.
 */
export class SepaySourceKey {
  private constructor(readonly value: string) {}

  static of(providerAccountId: string, bankReference: string): SepaySourceKey {
    const account = providerAccountId?.trim();
    const reference = bankReference?.trim();
    if (!account || !reference) {
      throw new ValidationException(
        'SePay source key needs providerAccountId and bankReference',
      );
    }
    return new SepaySourceKey(`${PREFIX}:${account}:${reference}`);
  }

  /** Null when the provider did not send enough data for a reliable key. */
  static tryOf(
    providerAccountId?: string | null,
    bankReference?: string | null,
  ): SepaySourceKey | null {
    return providerAccountId?.trim() && bankReference?.trim()
      ? SepaySourceKey.of(providerAccountId, bankReference)
      : null;
  }

  static fromValue(value: string): SepaySourceKey {
    if (!value?.startsWith(`${PREFIX}:`)) {
      throw new ValidationException(`Invalid SePay source key "${value}"`);
    }
    return new SepaySourceKey(value);
  }

  equals(other: SepaySourceKey): boolean {
    return this.value === other.value;
  }
}
