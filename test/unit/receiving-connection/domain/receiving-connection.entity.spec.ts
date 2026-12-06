import { ReceivingConnection } from 'modules/receiving-connection/domain/entities/receiving-connection.entity';
import { PaymentEnvironment } from 'modules/receiving-connection/domain/enums/payment-environment.enum';
import { ReceivingConnectionStatus } from 'modules/receiving-connection/domain/enums/receiving-connection-status.enum';
import { InvalidReceivingConnectionTransitionException } from 'modules/receiving-connection/domain/exceptions/invalid-receiving-connection-transition.exception';
import { BankAccount } from 'modules/receiving-connection/domain/value-objects/bank-account.vo';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

const DAY_MS = 24 * 60 * 60 * 1000;

function createConnection(): ReceivingConnection {
  return ReceivingConnection.createVerified({
    landlordId: generateUuid(),
    environment: PaymentEnvironment.SANDBOX,
    providerAccountId: ' acc-1 ',
    bankAccount: BankAccount.create({
      bankCode: 'vcb',
      accountNumber: '0123456789',
      accountName: 'NGUYEN VAN A',
    }),
  });
}

describe('BankAccount', () => {
  it.each([
    [' vcb ', 'VCB'],
    [' Vietcombank ', 'VCB'],
    [' MBBank ', 'MB'],
    [' acb ', 'ACB'],
  ])(
    'normalizes %s to %s and masks the account number',
    (bankCode, expected) => {
      const account = BankAccount.create({
        bankCode,
        accountNumber: ' 0123456789 ',
        accountName: 'NGUYEN VAN A',
      });

      expect(account.bankCode).toBe(expected);
      expect(account.accountNumber).toBe('0123456789');
      expect(account.masked()).toBe('******6789');
    },
  );

  it('rejects blank fields', () => {
    expect(() =>
      BankAccount.create({
        bankCode: ' ',
        accountNumber: '0123456789',
        accountName: 'NGUYEN VAN A',
      }),
    ).toThrow(ValidationException);
  });
});

describe('ReceivingConnection', () => {
  it('starts active, trimmed, and able to issue QR and match', () => {
    const connection = createConnection();

    expect(connection.status).toBe(ReceivingConnectionStatus.ACTIVE);
    expect(connection.providerAccountId).toBe('acc-1');
    expect(connection.monitorUntil).toBeNull();
    expect(connection.canIssueQr()).toBe(true);
    expect(connection.canMatch()).toBe(true);
  });

  it('rejects a blank provider account id', () => {
    expect(() =>
      ReceivingConnection.createVerified({
        landlordId: generateUuid(),
        environment: PaymentEnvironment.SANDBOX,
        providerAccountId: ' ',
        bankAccount: BankAccount.create({
          bankCode: 'VCB',
          accountNumber: '0123456789',
          accountName: 'NGUYEN VAN A',
        }),
      }),
    ).toThrow(ValidationException);
  });

  it('keeps matching a replaced account for 30 days but stops issuing QR', () => {
    const connection = createConnection();
    const replacedAt = new Date('2026-12-01T00:00:00Z');

    connection.markReplaced(replacedAt);

    expect(connection.status).toBe(ReceivingConnectionStatus.MONITORED);
    expect(connection.monitorUntil?.getTime()).toBe(
      replacedAt.getTime() + 30 * DAY_MS,
    );
    expect(connection.canIssueQr()).toBe(false);
    expect(
      connection.canMatch(new Date(replacedAt.getTime() + 29 * DAY_MS)),
    ).toBe(true);
    expect(
      connection.canMatch(new Date(replacedAt.getTime() + 30 * DAY_MS)),
    ).toBe(false);
    expect(
      connection.isMonitoringExpired(
        new Date(replacedAt.getTime() + 30 * DAY_MS),
      ),
    ).toBe(true);
  });

  it('closes a monitored account so it neither issues QR nor matches', () => {
    const connection = createConnection();
    connection.markReplaced();

    connection.close();

    expect(connection.status).toBe(ReceivingConnectionStatus.CLOSED);
    expect(connection.canIssueQr()).toBe(false);
    expect(connection.canMatch()).toBe(false);
  });

  it('reactivates a monitored account and clears the monitoring window', () => {
    const connection = createConnection();
    connection.markReplaced();

    connection.reactivate();

    expect(connection.status).toBe(ReceivingConnectionStatus.ACTIVE);
    expect(connection.monitorUntil).toBeNull();
  });

  it('rejects invalid transitions', () => {
    const connection = createConnection();

    expect(() => connection.close()).toThrow(
      InvalidReceivingConnectionTransitionException,
    );
    expect(() => connection.reactivate()).toThrow(
      InvalidReceivingConnectionTransitionException,
    );

    connection.markReplaced();
    connection.close();

    expect(() => connection.markReplaced()).toThrow(
      InvalidReceivingConnectionTransitionException,
    );
    expect(() => connection.reactivate()).toThrow(
      InvalidReceivingConnectionTransitionException,
    );
  });
});
