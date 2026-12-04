import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { isValidUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';

const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * Client `Idempotency-Key` plus the SHA-256 of the normalized request payload.
 * Same key + same hash returns the stored result; same key + different hash is
 * `409 IDEMPOTENCY_KEY_REUSED` (raised by the use case).
 */
export class IdempotencyRecord {
  private constructor(
    readonly key: Uuid,
    readonly requestHash: string,
  ) {}

  static parseKey(key: string | undefined): Uuid {
    if (!isValidUuid(key, { allowNilAndMax: true })) {
      throw new ValidationException('Idempotency-Key must be a UUID');
    }
    return key;
  }

  static of(key: string, requestHash: string): IdempotencyRecord {
    const validatedKey = IdempotencyRecord.parseKey(key);
    const hash = requestHash?.toLowerCase();
    if (!SHA256_HEX.test(hash ?? '')) {
      throw new ValidationException('requestHash must be a SHA-256 hex digest');
    }
    return new IdempotencyRecord(validatedKey, hash);
  }

  matches(requestHash: string): boolean {
    return this.requestHash === requestHash?.toLowerCase();
  }
}
