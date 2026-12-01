import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeOrmReceivingConnectionRepository } from './infrastructure/persistence/receiving-connection.repository';
import { ReceivingConnectionTypeormEntity } from './infrastructure/persistence/receiving-connection.typeorm-entity';
import { RECEIVING_CONNECTION_DI_TOKEN } from './receiving-connection.di-token';

/** Persistence of verified receiving accounts (P14-03b). Use cases live in P14-04b. */
@Module({
  imports: [TypeOrmModule.forFeature([ReceivingConnectionTypeormEntity])],
  providers: [
    {
      provide: RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY,
      useClass: TypeOrmReceivingConnectionRepository,
    },
  ],
  exports: [RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY],
})
export class ReceivingConnectionModule {}
