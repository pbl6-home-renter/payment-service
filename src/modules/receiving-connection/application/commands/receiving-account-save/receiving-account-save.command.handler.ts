import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { UNIT_OF_WORK_DI_TOKEN } from 'shared/application/di-tokens';
import type { IUnitOfWork } from 'shared/application/ports/unit-of-work.port';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { ReceivingConnection } from '../../../domain/entities/receiving-connection.entity';
import { PaymentEnvironment } from '../../../domain/enums/payment-environment.enum';
import { PaymentAccountAlreadyAssignedException } from '../../../domain/exceptions/payment-account-already-assigned.exception';
import { PaymentAccountUnavailableException } from '../../../domain/exceptions/payment-account-unavailable.exception';
import { ReceivingAccountActorForbiddenException } from '../../../domain/exceptions/receiving-account-actor-forbidden.exception';
import type { ReceivingConnectionRepository } from '../../../domain/repositories/receiving-connection.repository';
import { BankAccount } from '../../../domain/value-objects/bank-account.vo';
import { RECEIVING_CONNECTION_DI_TOKEN } from '../../../receiving-connection.di-token';
import type { SepayAccountReader } from '../../ports/sepay-account.reader';
import { ReceivingAccountSaveCommand } from './receiving-account-save.command';

@CommandHandler(ReceivingAccountSaveCommand)
export class ReceivingAccountSaveCommandHandler implements ICommandHandler<
  ReceivingAccountSaveCommand,
  ReceivingConnection
> {
  constructor(
    @Inject(RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY)
    private readonly connections: ReceivingConnectionRepository,
    @Inject(RECEIVING_CONNECTION_DI_TOKEN.SEPAY_ACCOUNT_READER)
    private readonly sepayAccounts: SepayAccountReader,
    @Inject(UNIT_OF_WORK_DI_TOKEN)
    private readonly unitOfWork: IUnitOfWork,
  ) {}

  async execute(
    command: ReceivingAccountSaveCommand,
  ): Promise<ReceivingConnection> {
    const { actor, bankCode, accountNumber } = command;
    if (
      actor.role !== UserRole.LANDLORD ||
      actor.status !== UserStatus.ACTIVE
    ) {
      throw new ReceivingAccountActorForbiddenException();
    }

    const account = await this.sepayAccounts.findByBankAccount(
      bankCode,
      accountNumber,
    );
    if (!account || account.vaOnly) {
      throw new PaymentAccountUnavailableException();
    }

    const landlordId = actor.id;
    const environment = PaymentEnvironment.SANDBOX;
    const { providerAccountId } = account;

    return this.unitOfWork.run(async (context) => {
      await this.connections.lockByLandlord(landlordId, context);
      const current = await this.connections.findActiveByLandlordForUpdate(
        landlordId,
        context,
      );
      if (current?.providerAccountId === providerAccountId) {
        return current;
      }

      if (
        await this.connections.existsAssignedToAnotherLandlord(
          environment,
          providerAccountId,
          landlordId,
          context,
        )
      ) {
        throw new PaymentAccountAlreadyAssignedException();
      }

      const monitored =
        await this.connections.findMonitoredByLandlordAndProviderAccount(
          landlordId,
          environment,
          providerAccountId,
          context,
        );
      if (current) {
        current.markReplaced();
        await this.connections.save(current, context);
      }

      monitored?.reactivate();
      const next =
        monitored ??
        ReceivingConnection.createVerified({
          landlordId,
          environment,
          providerAccountId,
          bankAccount: BankAccount.create(account),
        });
      await this.connections.save(next, context);
      return next;
    });
  }
}
