import { Module } from '@nestjs/common';
import { TypeOrmPaymentOpsSnapshotQuery } from './infrastructure/persistence/payment-ops-snapshot.query';
import { PaymentOpsMonitorScheduler } from './infrastructure/scheduler/payment-ops-monitor.scheduler';
import { PAYMENT_OPS_DI_TOKEN } from './payment-ops.di-token';

/** Operational monitoring: periodic snapshot logs and threshold alerts (P14-08c). */
@Module({
  providers: [
    {
      provide: PAYMENT_OPS_DI_TOKEN.SNAPSHOT_QUERY,
      useClass: TypeOrmPaymentOpsSnapshotQuery,
    },
    PaymentOpsMonitorScheduler,
  ],
})
export class PaymentOpsModule {}
