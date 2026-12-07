import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { SepayReconciliationCheckpointPort } from '../../application/ports/sepay-reconciliation-checkpoint.port';
import { SepayReconciliationCheckpointTypeormEntity } from './sepay-reconciliation-checkpoint.typeorm-entity';

@Injectable()
export class TypeOrmSepayReconciliationCheckpointRepository implements SepayReconciliationCheckpointPort {
  constructor(
    @InjectRepository(SepayReconciliationCheckpointTypeormEntity)
    private readonly repository: Repository<SepayReconciliationCheckpointTypeormEntity>,
  ) {}

  async read(providerAccountId: Uuid): Promise<Date | null> {
    const checkpoint = await this.repository.findOneBy({ providerAccountId });
    return checkpoint?.coveredThrough ?? null;
  }

  async advance(
    providerAccountId: Uuid,
    previous: Date | null,
    coveredThrough: Date,
  ): Promise<void> {
    if (!previous) {
      await this.repository
        .createQueryBuilder()
        .insert()
        .values({ providerAccountId, coveredThrough })
        .orIgnore()
        .execute();
      return;
    }
    await this.repository
      .createQueryBuilder()
      .update()
      .set({ coveredThrough })
      .where({ providerAccountId, coveredThrough: previous })
      .andWhere('covered_through < :coveredThrough', { coveredThrough })
      .execute();
  }
}
