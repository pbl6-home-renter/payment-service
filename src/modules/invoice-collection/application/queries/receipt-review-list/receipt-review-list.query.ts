import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class ReceiptReviewListQuery {
  constructor(
    readonly landlordId: Uuid,
    readonly limit: number,
    readonly cursor?: string,
  ) {}
}
