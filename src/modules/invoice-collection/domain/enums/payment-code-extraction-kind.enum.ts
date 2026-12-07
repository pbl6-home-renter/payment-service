export enum PaymentCodeExtractionKind {
  /** Exactly one distinct payment code in the SePay `code` and the transfer content. */
  FOUND = 'found',
  NONE = 'none',
  /** Two or more distinct codes: never guess which invoice was meant. */
  AMBIGUOUS = 'ambiguous',
}
