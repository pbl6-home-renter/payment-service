import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export class ReceivingAccountGetQuery {
  constructor(readonly landlordId: Uuid) {}
}
