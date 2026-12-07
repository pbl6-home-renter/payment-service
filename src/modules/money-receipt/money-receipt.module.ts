import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeOrmMoneyReceiptRepository } from './infrastructure/persistence/money-receipt.repository';
import { MoneyReceiptSepayIdentityTypeormEntity } from './infrastructure/persistence/money-receipt-sepay-identity.typeorm-entity';
import { MoneyReceiptTypeormEntity } from './infrastructure/persistence/money-receipt.typeorm-entity';
import { MONEY_RECEIPT_DI_TOKEN } from './money-receipt.di-token';

/** Persistence of incoming money source records (P14-03d). Ingest lives in P14-06b/P14-07a. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      MoneyReceiptTypeormEntity,
      MoneyReceiptSepayIdentityTypeormEntity,
    ]),
  ],
  providers: [
    {
      provide: MONEY_RECEIPT_DI_TOKEN.REPOSITORY,
      useClass: TypeOrmMoneyReceiptRepository,
    },
  ],
  exports: [MONEY_RECEIPT_DI_TOKEN.REPOSITORY],
})
export class MoneyReceiptModule {}
