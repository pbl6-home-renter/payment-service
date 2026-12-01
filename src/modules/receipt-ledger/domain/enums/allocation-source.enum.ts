export enum AllocationSource {
  /** Matcher: payment code and receiving account both matched (P14-06c). */
  AUTO = 'auto',
  /** Manual receipt recorded against its invoice (P14-07a). */
  MANUAL_RECEIPT = 'manual_receipt',
  /** Landlord attached an unmatched receipt with a reason (P14-07d). */
  REVIEW = 'review',
}
