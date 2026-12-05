import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { InvoiceCollectionCalculator } from 'modules/invoice-collection/domain/services/invoice-collection.calculator';
import type { InvoiceContextReader } from 'modules/invoice-context/application/ports/invoice-context.reader';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { INVOICE_CONTEXT_DI_TOKEN } from 'modules/invoice-context/invoice-context.di-token';
import { InvoiceNotIssuedException } from 'modules/receipt-ledger/domain/exceptions/invoice-not-issued.exception';
import type { InvoiceCollectionLockRepository } from 'modules/receipt-ledger/domain/repositories/invoice-collection-lock.repository';
import type { LedgerEntryRepository } from 'modules/receipt-ledger/domain/repositories/ledger-entry.repository';
import { RECEIPT_LEDGER_DI_TOKEN } from 'modules/receipt-ledger/receipt-ledger.di-token';
import type { ReceivingConnectionRepository } from 'modules/receiving-connection/domain/repositories/receiving-connection.repository';
import { RECEIVING_CONNECTION_DI_TOKEN } from 'modules/receiving-connection/receiving-connection.di-token';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import type { TransactionContext } from 'shared/domain/repositories/transaction-context';
import { PaymentQrIssuance } from '../../../domain/entities/payment-qr-issuance.entity';
import { PaymentReference } from '../../../domain/entities/payment-reference.entity';
import type { CreatePaymentReferenceProps } from '../../../domain/entities/payment-reference.props';
import { InvoiceFullyPaidException } from '../../../domain/exceptions/invoice-fully-paid.exception';
import { PaymentAccountNotConfiguredException } from '../../../domain/exceptions/payment-account-not-configured.exception';
import { PaymentCodeCollisionException } from '../../../domain/exceptions/payment-code-collision.exception';
import { PaymentCodeUnavailableException } from '../../../domain/exceptions/payment-code-unavailable.exception';
import { PaymentQrActorForbiddenException } from '../../../domain/exceptions/payment-qr-actor-forbidden.exception';
import type { PaymentQrIssuanceRepository } from '../../../domain/repositories/payment-qr-issuance.repository';
import type { PaymentReferenceRepository } from '../../../domain/repositories/payment-reference.repository';
import { VndAmount } from '../../../domain/value-objects/vnd-amount.vo';
import { PAYMENT_REFERENCE_DI_TOKEN } from '../../../payment-reference.di-token';
import type { InvoicePaymentQrResult } from '../../models/invoice-payment-qr.model';
import type { PaymentQrUrlPort } from '../../ports/payment-qr-url.port';
import { InvoicePaymentQrCreateCommand } from './invoice-payment-qr-create.command';

const MAX_PAYMENT_CODE_ATTEMPTS = 5;

@CommandHandler(InvoicePaymentQrCreateCommand)
export class InvoicePaymentQrCreateCommandHandler implements ICommandHandler<
  InvoicePaymentQrCreateCommand,
  InvoicePaymentQrResult
> {
  constructor(
    @Inject(INVOICE_CONTEXT_DI_TOKEN.READER)
    private readonly invoices: InvoiceContextReader,
    @Inject(RECEIPT_LEDGER_DI_TOKEN.INVOICE_COLLECTION_LOCK_REPOSITORY)
    private readonly invoiceLocks: InvoiceCollectionLockRepository,
    @Inject(RECEIPT_LEDGER_DI_TOKEN.LEDGER_ENTRY_REPOSITORY)
    private readonly ledger: LedgerEntryRepository,
    @Inject(RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY)
    private readonly connections: ReceivingConnectionRepository,
    @Inject(PAYMENT_REFERENCE_DI_TOKEN.REFERENCE_REPOSITORY)
    private readonly references: PaymentReferenceRepository,
    @Inject(PAYMENT_REFERENCE_DI_TOKEN.QR_ISSUANCE_REPOSITORY)
    private readonly issuances: PaymentQrIssuanceRepository,
    @Inject(PAYMENT_REFERENCE_DI_TOKEN.QR_URL)
    private readonly qrUrls: PaymentQrUrlPort,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
  ) {}

  async execute(
    command: InvoicePaymentQrCreateCommand,
  ): Promise<InvoicePaymentQrResult> {
    const { invoiceId, actor } = command;
    if (actor.status !== UserStatus.ACTIVE) {
      throw new PaymentQrActorForbiddenException();
    }

    const invoice = await this.invoices.get(
      invoiceId,
      actor.id,
      InvoiceAction.CREATE_QR,
    );
    if (invoice.invoiceStatus !== InvoiceStatus.ISSUED) {
      throw new InvoiceNotIssuedException();
    }
    const { landlordId, totalAmount } = invoice;

    return this.unitOfWork.run(async (context) => {
      // Ledger and cancellation writers take the invoice lock. Account switches
      // take the landlord lock before locking or replacing the active connection.
      const lock = await this.invoiceLocks.getOrCreateForUpdate(
        invoiceId,
        landlordId,
        context,
      );
      lock.assertCanAllocate();
      await this.connections.lockByLandlord(landlordId, context);

      const collected = await this.ledger.sumEffectiveByInvoice(
        invoiceId,
        context,
      );
      const { remainingAmount } = InvoiceCollectionCalculator.calculate(
        totalAmount,
        collected,
        0, // Excess refunds do not change the outstanding balance.
      );
      if (remainingAmount === 0) {
        throw new InvoiceFullyPaidException();
      }

      const connection = await this.connections.findActiveByLandlordForUpdate(
        landlordId,
        context,
      );
      if (!connection) {
        throw new PaymentAccountNotConfiguredException();
      }

      const amount = VndAmount.of(remainingAmount);
      const reference = await this.getOrCreateReference(
        { invoiceId, landlordId },
        context,
      );
      const { code } = reference;
      const account = connection.bankAccount;
      const qrUrl = this.qrUrls.build(account, amount, code);
      await this.issuances.save(
        PaymentQrIssuance.create({
          paymentReferenceId: reference.id,
          receivingConnectionId: connection.id,
          amount,
          issuedByUserId: actor.id,
        }),
        context,
      );
      return { code, amount, account, qrUrl };
    });
  }

  private async getOrCreateReference(
    props: CreatePaymentReferenceProps,
    context: TransactionContext,
  ): Promise<PaymentReference> {
    const stored = await this.references.findByInvoiceId(
      props.invoiceId,
      context,
    );
    if (stored) {
      return stored;
    }

    for (let attempt = 0; attempt < MAX_PAYMENT_CODE_ATTEMPTS; attempt++) {
      try {
        return await this.references.insertIfAbsent(
          PaymentReference.create(props),
          context,
        );
      } catch (error) {
        if (!(error instanceof PaymentCodeCollisionException)) {
          throw error;
        }
      }
    }
    throw new PaymentCodeUnavailableException();
  }
}
