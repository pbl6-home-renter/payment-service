import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeOrmInvoiceCollectionLockRepository } from './infrastructure/persistence/invoice-collection-lock.repository';
import { InvoiceCollectionLockTypeormEntity } from './infrastructure/persistence/invoice-collection-lock.typeorm-entity';
import { TypeOrmLedgerEntryRepository } from './infrastructure/persistence/ledger-entry.repository';
import { LedgerEntryTypeormEntity } from './infrastructure/persistence/ledger-entry.typeorm-entity';
import { RECEIPT_LEDGER_DI_TOKEN } from './receipt-ledger.di-token';

/**
 * Persistence of allocation/adjustment ledger entries and the per-invoice collection
 * lock (P14-03e). Use cases live in P14-06c, P14-07a/b/d and P14-05d.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      LedgerEntryTypeormEntity,
      InvoiceCollectionLockTypeormEntity,
    ]),
  ],
  providers: [
    {
      provide: RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY,
      useClass: TypeOrmLedgerEntryRepository,
    },
    {
      provide: RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY,
      useClass: TypeOrmInvoiceCollectionLockRepository,
    },
  ],
  exports: [
    RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY,
    RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY,
  ],
})
export class ReceiptLedgerModule {}
