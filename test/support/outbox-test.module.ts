import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxTypeormEntity } from 'modules/outbox/infrastructure/persistence/outbox.typeorm-entity';
import { TypeOrmOutboxRepository } from 'modules/outbox/infrastructure/persistence/outbox.repository';
import { OUTBOX_DI_TOKEN } from 'modules/outbox/outbox.di-token';

/** Keep real transactional persistence without starting a broker relay in API tests. */
@Module({
  imports: [TypeOrmModule.forFeature([OutboxTypeormEntity])],
  providers: [
    { provide: OUTBOX_DI_TOKEN.REPOSITORY, useClass: TypeOrmOutboxRepository },
  ],
  exports: [OUTBOX_DI_TOKEN.REPOSITORY],
})
export class OutboxTestModule {}
