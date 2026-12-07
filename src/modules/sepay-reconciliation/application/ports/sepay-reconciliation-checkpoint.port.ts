import type { Uuid } from 'shared/domain/value-objects/uuid.vo';

export interface SepayReconciliationCheckpointPort {
  read(providerAccountId: Uuid): Promise<Date | null>;

  /** A stale worker leaves a checkpoint advanced by another worker alone. */
  advance(
    providerAccountId: Uuid,
    previous: Date | null,
    coveredThrough: Date,
  ): Promise<void>;
}
