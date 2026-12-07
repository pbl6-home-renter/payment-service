import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import { ApiConfigService } from 'shared/infrastructure/config/api-config.service';
import { TypeormModule } from 'shared/infrastructure/database/typeorm.module';
import { TypeOrmUnitOfWork } from 'shared/infrastructure/database/transaction/typeorm-unit-of-work';
import { InternalHttpModule } from 'shared/infrastructure/http/internal-http.module';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    TypeormModule,
    InternalHttpModule,
  ],
  providers: [
    ApiConfigService,
    { provide: UNIT_OF_WORK_DI_TOKEN, useClass: TypeOrmUnitOfWork },
  ],
  exports: [
    ApiConfigService,
    UNIT_OF_WORK_DI_TOKEN,
    TypeormModule,
    InternalHttpModule,
  ],
})
export class SepayBackfillInfrastructureModule {}
