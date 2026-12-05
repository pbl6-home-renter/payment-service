import type { AuthenticatedUser } from 'shared/application/auth/authenticated-user';

export class ReceivingAccountSaveCommand {
  constructor(
    readonly actor: AuthenticatedUser,
    readonly bankCode: string,
    readonly accountNumber: string,
  ) {}
}
