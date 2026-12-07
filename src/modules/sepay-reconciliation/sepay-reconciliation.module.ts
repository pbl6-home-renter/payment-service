import { type DynamicModule, Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { TypeOrmModule } from '@nestjs/typeorm';
import axios from 'axios';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { InvoiceCollectionModule } from 'modules/invoice-collection/invoice-collection.module';
import { SepayWebhookModule } from 'modules/sepay-webhook/sepay-webhook.module';
import { SepayTransactionsReconcileCommandHandler } from './application/commands/sepay-transactions-reconcile/sepay-transactions-reconcile.command.handler';
import { SepayHttpTransactionReader } from './infrastructure/http/sepay-http-transaction.reader';
import { TypeOrmSepayReconciliationAccountQuery } from './infrastructure/persistence/sepay-reconciliation-account.query';
import { TypeOrmSepayReconciliationCheckpointRepository } from './infrastructure/persistence/sepay-reconciliation-checkpoint.repository';
import { SepayReconciliationCheckpointTypeormEntity } from './infrastructure/persistence/sepay-reconciliation-checkpoint.typeorm-entity';
import { SepayReconciliationScheduler } from './infrastructure/scheduler/sepay-reconciliation.scheduler';
import { SEPAY_RECONCILIATION_DI_TOKEN } from './sepay-reconciliation.di-token';

@Module({
  imports: [
    CqrsModule,
    TypeOrmModule.forFeature([SepayReconciliationCheckpointTypeormEntity]),
    SepayWebhookModule,
    InvoiceCollectionModule,
  ],
  providers: [
    SepayTransactionsReconcileCommandHandler,
    {
      provide: SEPAY_RECONCILIATION_DI_TOKEN.HTTP,
      inject: [ApiConfigService],
      useFactory: (config: ApiConfigService) =>
        axios.create({ baseURL: config.sepay.apiBaseUrl, maxRedirects: 0 }),
    },
    {
      provide: SEPAY_RECONCILIATION_DI_TOKEN.TRANSACTIONS,
      useClass: SepayHttpTransactionReader,
    },
    {
      provide: SEPAY_RECONCILIATION_DI_TOKEN.ACCOUNTS,
      useClass: TypeOrmSepayReconciliationAccountQuery,
    },
    {
      provide: SEPAY_RECONCILIATION_DI_TOKEN.CHECKPOINTS,
      useClass: TypeOrmSepayReconciliationCheckpointRepository,
    },
  ],
  exports: [CqrsModule],
})
export class SepayReconciliationModule {
  static withScheduler(): DynamicModule {
    return {
      module: SepayReconciliationModule,
      providers: [SepayReconciliationScheduler],
    };
  }
}
