import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import axios, { AxiosInstance } from 'axios';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { SepayHttpAccountReader } from './infrastructure/http/sepay-account.reader';
import { TypeOrmReceivingConnectionRepository } from './infrastructure/persistence/receiving-connection.repository';
import { ReceivingConnectionTypeormEntity } from './infrastructure/persistence/receiving-connection.typeorm-entity';
import { RECEIVING_CONNECTION_DI_TOKEN } from './receiving-connection.di-token';

/**
 * Verified receiving accounts: persistence (P14-03b) and SePay account lookup (P14-04a).
 * Use cases live in P14-04b.
 */
@Module({
  imports: [TypeOrmModule.forFeature([ReceivingConnectionTypeormEntity])],
  providers: [
    {
      provide: RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY,
      useClass: TypeOrmReceivingConnectionRepository,
    },
    {
      provide: RECEIVING_CONNECTION_DI_TOKEN.SEPAY_HTTP,
      inject: [ApiConfigService],
      useFactory: (config: ApiConfigService): AxiosInstance =>
        axios.create({ baseURL: config.sepay.apiBaseUrl }),
    },
    {
      provide: RECEIVING_CONNECTION_DI_TOKEN.SEPAY_ACCOUNT_READER,
      useClass: SepayHttpAccountReader,
    },
  ],
  exports: [RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY],
})
export class ReceivingConnectionModule {}
