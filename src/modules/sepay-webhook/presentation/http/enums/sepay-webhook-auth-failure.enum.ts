/** Why a webhook was rejected before parsing; logged, never returned to the caller. */
export enum SepayWebhookAuthFailure {
  MISSING_HEADERS = 'missing_headers',
  EXPIRED_TIMESTAMP = 'expired_timestamp',
  NOT_RAW_BODY = 'not_raw_body',
  SECRET_MISSING = 'secret_missing',
  BAD_SIGNATURE = 'bad_signature',
}
