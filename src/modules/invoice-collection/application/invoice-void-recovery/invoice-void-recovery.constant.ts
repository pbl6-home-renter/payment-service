export class InvoiceVoidRecoveryConstant {
  /** A reservation older than this has likely lost its completion call. */
  static readonly STALE_AFTER_MS = 10 * 60 * 1000;
  static readonly INTERVAL_MS = 60 * 1000;
  static readonly BATCH_SIZE = 50;
}
