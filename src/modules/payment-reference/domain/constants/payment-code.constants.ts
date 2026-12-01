/**
 * Transfer code printed on every QR of an invoice. The prefix must match the payment
 * code prefix configured in SePay so the webhook extracts it into `code`.
 * The alphabet drops look-alike characters (0/O, 1/I) for manual typing.
 */
export const PAYMENT_CODE_PREFIX = 'RTF';
export const PAYMENT_CODE_RANDOM_LENGTH = 10;
export const PAYMENT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
