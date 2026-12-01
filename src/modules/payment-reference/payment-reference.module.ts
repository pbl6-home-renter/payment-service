import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TypeOrmPaymentQrIssuanceRepository } from './infrastructure/persistence/payment-qr-issuance.repository';
import { PaymentQrIssuanceTypeormEntity } from './infrastructure/persistence/payment-qr-issuance.typeorm-entity';
import { TypeOrmPaymentReferenceRepository } from './infrastructure/persistence/payment-reference.repository';
import { PaymentReferenceTypeormEntity } from './infrastructure/persistence/payment-reference.typeorm-entity';
import { PAYMENT_REFERENCE_DI_TOKEN } from './payment-reference.di-token';

/** Persistence of invoice transfer codes and QR history (P14-03c). QR use case lives in P14-05b. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      PaymentReferenceTypeormEntity,
      PaymentQrIssuanceTypeormEntity,
    ]),
  ],
  providers: [
    {
      provide: PAYMENT_REFERENCE_DI_TOKEN.REFERENCE_REPOSITORY,
      useClass: TypeOrmPaymentReferenceRepository,
    },
    {
      provide: PAYMENT_REFERENCE_DI_TOKEN.QR_ISSUANCE_REPOSITORY,
      useClass: TypeOrmPaymentQrIssuanceRepository,
    },
  ],
  exports: [
    PAYMENT_REFERENCE_DI_TOKEN.REFERENCE_REPOSITORY,
    PAYMENT_REFERENCE_DI_TOKEN.QR_ISSUANCE_REPOSITORY,
  ],
})
export class PaymentReferenceModule {}
