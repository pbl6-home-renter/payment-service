export enum MoneyReceiptMethod {
  SEPAY = 'sepay',
  CASH = 'cash',
  EXTERNAL_TRANSFER = 'external_transfer',
  MANUAL_UNSPECIFIED = 'manual_unspecified',
}

export const MANUAL_MONEY_RECEIPT_METHODS = [
  MoneyReceiptMethod.CASH,
  MoneyReceiptMethod.EXTERNAL_TRANSFER,
] as const;

export type ManualMoneyReceiptMethod =
  (typeof MANUAL_MONEY_RECEIPT_METHODS)[number];
