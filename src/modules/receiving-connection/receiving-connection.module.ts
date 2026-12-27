import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { TypeOrmModule } from '@nestjs/typeorm';
import axios, { AxiosInstance } from 'axios';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { ReceivingAccountSaveCommandHandler } from './application/commands/receiving-account-save/receiving-account-save.command.handler';
import { ReceivingAccountGetQueryHandler } from './application/queries/receiving-account-get/receiving-account-get.query.handler';
import { SepayHttpAccountReader } from './infrastructure/http/sepay-account.reader';
import { TypeOrmReceivingConnectionRepository } from './infrastructure/persistence/receiving-connection.repository';
import { ReceivingConnectionTypeormEntity } from './infrastructure/persistence/receiving-connection.typeorm-entity';
import { ReceivingAccountInternalController } from './presentation/http/controllers/receiving-account-internal.controller';
import { ReceivingAccountController } from './presentation/http/controllers/receiving-account.controller';
import { RECEIVING_CONNECTION_DI_TOKEN } from './receiving-connection.di-token';

@Module({
  imports: [
    CqrsModule,
    TypeOrmModule.forFeature([ReceivingConnectionTypeormEntity]),
  ],
  controllers: [ReceivingAccountController, ReceivingAccountInternalController],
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
    ReceivingAccountGetQueryHandler,
    ReceivingAccountSaveCommandHandler,
  ],
  exports: [RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY],
})
export class ReceivingConnectionModule {}
