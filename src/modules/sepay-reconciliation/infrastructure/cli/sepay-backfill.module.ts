import { Module } from '@nestjs/common';
import { SepayReconciliationModule } from '../../sepay-reconciliation.module';
import { SepayBackfillInfrastructureModule } from './sepay-backfill-infrastructure.module';

@Module({
  imports: [SepayBackfillInfrastructureModule, SepayReconciliationModule],
})
export class SepayBackfillModule {}
