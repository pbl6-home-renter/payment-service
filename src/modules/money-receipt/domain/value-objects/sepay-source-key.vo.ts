import { ValidationException } from 'shared/domain/exceptions/validation.exception';

const PREFIX = 'sepay';
const MAX_LENGTH = 255;

/**
 * Identity of one SePay transaction shared by the webhook and API v2, so both
 * channels store it once. P14-01 records PM approval of the assumed pair
 * `(providerAccountId, bankReference)` pending sandbox PoC confirmation.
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
    if (!providerAccountId?.trim() || !bankReference?.trim()) {
      return null;
    }
    const key = SepaySourceKey.of(providerAccountId, bankReference);
    return key.value.length <= MAX_LENGTH ? key : null;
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
