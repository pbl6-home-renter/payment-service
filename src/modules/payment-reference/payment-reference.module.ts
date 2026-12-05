import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InvoiceContextModule } from 'modules/invoice-context/invoice-context.module';
import { ReceiptLedgerModule } from 'modules/receipt-ledger/receipt-ledger.module';
import { ReceivingConnectionModule } from 'modules/receiving-connection/receiving-connection.module';
import { InvoicePaymentQrCreateCommandHandler } from './application/commands/invoice-payment-qr-create/invoice-payment-qr-create.command.handler';
import { SepayQrUrlAdapter } from './infrastructure/http/sepay-qr-url.adapter';
import { TypeOrmPaymentQrIssuanceRepository } from './infrastructure/persistence/payment-qr-issuance.repository';
import { PaymentQrIssuanceTypeormEntity } from './infrastructure/persistence/payment-qr-issuance.typeorm-entity';
import { TypeOrmPaymentReferenceRepository } from './infrastructure/persistence/payment-reference.repository';
import { PaymentReferenceTypeormEntity } from './infrastructure/persistence/payment-reference.typeorm-entity';
import { PAYMENT_REFERENCE_DI_TOKEN } from './payment-reference.di-token';
import { InvoicePaymentQrController } from './presentation/http/controllers/invoice-payment-qr.controller';

@Module({
  imports: [
    CqrsModule,
    InvoiceContextModule,
    ReceiptLedgerModule,
    ReceivingConnectionModule,
    TypeOrmModule.forFeature([
      PaymentReferenceTypeormEntity,
      PaymentQrIssuanceTypeormEntity,
    ]),
  ],
  controllers: [InvoicePaymentQrController],
  providers: [
    InvoicePaymentQrCreateCommandHandler,
    { provide: PAYMENT_REFERENCE_DI_TOKEN.QR_URL, useClass: SepayQrUrlAdapter },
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
