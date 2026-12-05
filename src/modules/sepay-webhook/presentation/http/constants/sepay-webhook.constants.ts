export const SEPAY_WEBHOOK_PATH = 'payments/webhooks/sepay';
export const SEPAY_WEBHOOK_BODY_LIMIT_BYTES = 16 * 1024;
export const SEPAY_WEBHOOK_SIGNATURE_HEADER = 'X-SePay-Signature';
export const SEPAY_WEBHOOK_TIMESTAMP_HEADER = 'X-SePay-Timestamp';
export const SEPAY_WEBHOOK_SIGNATURE_PATTERN = /^sha256=[0-9a-fA-F]{64}$/;
export const SEPAY_WEBHOOK_TIMESTAMP_PATTERN = /^[0-9]{1,16}$/;
export const SEPAY_WEBHOOK_TOLERANCE_SECONDS = 300;
