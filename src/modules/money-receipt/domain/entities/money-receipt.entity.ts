import { AggregateRoot } from 'shared/domain/base/aggregate-root';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import {
  MANUAL_MONEY_RECEIPT_METHODS,
  MoneyReceiptMethod,
} from '../enums/money-receipt-method.enum';
import { MoneyReceiptReviewReason } from '../enums/money-receipt-review-reason.enum';
import { MoneyReceiptSource } from '../enums/money-receipt-source.enum';
import { MoneyReceiptStatus } from '../enums/money-receipt-status.enum';
import { InvalidMoneyReceiptTransitionException } from '../exceptions/invalid-money-receipt-transition.exception';
import { ReceiptAlreadyAllocatedException } from '../exceptions/receipt-already-allocated.exception';
import { IdempotencyRecord } from '../value-objects/idempotency-record.vo';
import { SepaySourceKey } from '../value-objects/sepay-source-key.vo';
import { VndAmount } from '../value-objects/vnd-amount.vo';
import {
  MoneyReceiptProps,
  RecordManualReceiptProps,
  RecordSepayReceiptProps,
} from './money-receipt.props';

/**
 * Source record of money that actually came in. It is never tied to an invoice by
 * itself: only an allocation ledger entry (receipt-ledger module) makes it count.
 */
export class MoneyReceipt extends AggregateRoot {
  readonly source: MoneyReceiptSource;
  readonly method: MoneyReceiptMethod;
  readonly amount: VndAmount;
  readonly occurredAt: Date;
  readonly landlordId: Uuid | null;
  readonly receivingConnectionId: Uuid | null;
  readonly sourceKey: SepaySourceKey | null;
  readonly providerTransactionId: string | null;
  readonly paymentCode: string | null;
  readonly bankCode: string | null;
  readonly content: string | null;
  readonly note: string | null;
  readonly rawPayload: Record<string, unknown> | null;
  readonly idempotency: IdempotencyRecord | null;
  readonly createdByUserId: Uuid | null;
  private _status: MoneyReceiptStatus;
  private _reviewReason: MoneyReceiptReviewReason | null;
  private _candidateInvoiceId: Uuid | null;

  private constructor(props: MoneyReceiptProps) {
    super(props.id, props.createdAt, props.updatedAt);
    this.source = props.source;
    this.method = props.method;
    this.amount = props.amount;
    this.occurredAt = props.occurredAt;
    this.landlordId = props.landlordId;
    this.receivingConnectionId = props.receivingConnectionId;
    this.sourceKey = props.sourceKey;
    this.providerTransactionId = props.providerTransactionId;
    this.paymentCode = props.paymentCode;
    this.bankCode = props.bankCode;
    this.content = props.content;
    this.note = props.note;
    this.rawPayload = props.rawPayload;
    this.idempotency = props.idempotency;
    this.createdByUserId = props.createdByUserId;
    this._status = props.status;
    this._reviewReason = props.reviewReason;
    this._candidateInvoiceId = props.candidateInvoiceId;
  }

  /**
   * Without a reliable source key or a known receiving account the money is
   * quarantined; otherwise it waits in `needs_review` until the matcher allocates it.
   */
  static recordSepay(props: RecordSepayReceiptProps): MoneyReceipt {
    const providerTransactionId = props.providerTransactionId?.trim();
    if (!providerTransactionId) {
      throw new ValidationException('providerTransactionId is required');
    }

    const sourceKey = SepaySourceKey.tryOf(
      props.providerAccountId,
      props.bankReference,
    );
    const knownAccount = Boolean(
      !props.quarantineReason &&
      props.landlordId &&
      props.receivingConnectionId,
    );

    let reviewReason: MoneyReceiptReviewReason | null =
      props.quarantineReason ?? null;
    if (reviewReason === null && !sourceKey) {
      reviewReason = MoneyReceiptReviewReason.MISSING_SOURCE_KEY;
    } else if (reviewReason === null && !knownAccount) {
      reviewReason = MoneyReceiptReviewReason.UNKNOWN_ACCOUNT;
    }

    return MoneyReceipt.createNew({
      source: MoneyReceiptSource.SEPAY,
      method: MoneyReceiptMethod.SEPAY,
      amount: props.amount,
      occurredAt: props.occurredAt,
      landlordId: knownAccount ? (props.landlordId ?? null) : null,
      receivingConnectionId: knownAccount
        ? (props.receivingConnectionId ?? null)
        : null,
      sourceKey,
      providerTransactionId,
      paymentCode: props.paymentCode?.trim().toUpperCase() || null,
      bankCode: props.bankCode ?? null,
      content: props.content ?? null,
      note: null,
      rawPayload: props.rawPayload ?? null,
      status: reviewReason
        ? MoneyReceiptStatus.QUARANTINED
        : MoneyReceiptStatus.NEEDS_REVIEW,
      reviewReason,
      candidateInvoiceId: null,
      idempotency: null,
      createdByUserId: null,
    });
  }

  /** Created unallocated; the P14-07a use case allocates it in the same transaction. */
  static recordManual(props: RecordManualReceiptProps): MoneyReceipt {
    if (
      props.method !== MoneyReceiptMethod.MANUAL_UNSPECIFIED &&
      !MANUAL_MONEY_RECEIPT_METHODS.includes(props.method)
    ) {
      throw new ValidationException(
        'Manual receipts are cash or external transfers',
      );
    }

    return MoneyReceipt.createNew({
      source: MoneyReceiptSource.MANUAL,
      method: props.method,
      amount: props.amount,
      occurredAt: props.occurredAt,
      landlordId: props.landlordId,
      receivingConnectionId: null,
      sourceKey: null,
      providerTransactionId: null,
      paymentCode: null,
      bankCode: null,
      content: null,
      note: props.note?.trim() || null,
      rawPayload: null,
      status: MoneyReceiptStatus.NEEDS_REVIEW,
      reviewReason: null,
      candidateInvoiceId: null,
      idempotency: props.idempotency,
      createdByUserId: props.createdByUserId,
    });
  }

  static reconstitute(props: MoneyReceiptProps): MoneyReceipt {
    return new MoneyReceipt(props);
  }

  private static createNew(
    props: Omit<MoneyReceiptProps, 'id' | 'createdAt' | 'updatedAt'>,
  ): MoneyReceipt {
    const now = new Date();
    return new MoneyReceipt({
      ...props,
      id: generateUuid(),
      createdAt: now,
      updatedAt: now,
    });
  }

  get status(): MoneyReceiptStatus {
    return this._status;
  }

  get reviewReason(): MoneyReceiptReviewReason | null {
    return this._reviewReason;
  }

  get candidateInvoiceId(): Uuid | null {
    return this._candidateInvoiceId;
  }

  isManual(): boolean {
    return this.source === MoneyReceiptSource.MANUAL;
  }

  /** A SePay receipt from a known account that the matcher has yet to decide on. */
  isAwaitingMatch(): boolean {
    return (
      this.source === MoneyReceiptSource.SEPAY &&
      this._status === MoneyReceiptStatus.NEEDS_REVIEW &&
      this._reviewReason === null
    );
  }

  /** Call together with appending the allocation ledger entry. */
  markAllocated(): void {
    this.assertNeedsReview('be allocated');
    this._status = MoneyReceiptStatus.ALLOCATED;
    this._reviewReason = null;
    this._candidateInvoiceId = null;
  }

  /** Matched an invoice whose cancellation is reserved: keep it for re-allocation. */
  holdForInvoice(invoiceId: Uuid): void {
    this.assertNeedsReview('be held for an invoice');
    this._reviewReason = MoneyReceiptReviewReason.INVOICE_CLOSING;
    this._candidateInvoiceId = invoiceId;
  }

  /** The matcher could not allocate it; the owning landlord reviews it (P14-07d). */
  sendToReview(reason: MoneyReceiptReviewReason): void {
    this.assertNeedsReview('be sent to review');
    this._reviewReason = reason;
    this._candidateInvoiceId = null;
  }

  private assertNeedsReview(action: string): void {
    if (this._status === MoneyReceiptStatus.ALLOCATED) {
      throw new ReceiptAlreadyAllocatedException();
    }
    if (this._status !== MoneyReceiptStatus.NEEDS_REVIEW) {
      throw new InvalidMoneyReceiptTransitionException(
        this.id,
        this._status,
        action,
      );
    }
  }
}
