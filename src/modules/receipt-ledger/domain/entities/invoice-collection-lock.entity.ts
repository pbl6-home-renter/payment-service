import { AggregateRoot } from 'shared/domain/base/aggregate-root';
import { generateUuid, Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceCollectionState } from '../enums/invoice-collection-state.enum';
import { InvoiceHasReceiptsException } from '../exceptions/invoice-has-receipts.exception';
import { InvoiceNotIssuedException } from '../exceptions/invoice-not-issued.exception';
import { InvoicePaymentClosingException } from '../exceptions/invoice-payment-closing.exception';
import { VoidCancellationMismatchException } from '../exceptions/void-cancellation-mismatch.exception';
import { InvoiceCollectionLockProps } from './invoice-collection-lock.props';

/**
 * Per-invoice row locked (`SELECT ... FOR UPDATE`) by every allocation and by the
 * cancellation reservation, so commit order decides which one wins (P14-D111).
 */
export class InvoiceCollectionLock extends AggregateRoot {
  readonly invoiceId: Uuid;
  readonly landlordId: Uuid;
  private _state: InvoiceCollectionState;
  private _cancellationId: Uuid | null;

  private constructor(props: InvoiceCollectionLockProps) {
    super(props.id, props.createdAt, props.updatedAt);
    this.invoiceId = props.invoiceId;
    this.landlordId = props.landlordId;
    this._state = props.state;
    this._cancellationId = props.cancellationId;
  }

  static open(invoiceId: Uuid, landlordId: Uuid): InvoiceCollectionLock {
    const now = new Date();
    return new InvoiceCollectionLock({
      id: generateUuid(),
      invoiceId,
      landlordId,
      state: InvoiceCollectionState.OPEN,
      cancellationId: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  static reconstitute(
    props: InvoiceCollectionLockProps,
  ): InvoiceCollectionLock {
    return new InvoiceCollectionLock(props);
  }

  get state(): InvoiceCollectionState {
    return this._state;
  }

  get cancellationId(): Uuid | null {
    return this._cancellationId;
  }

  canAllocate(): boolean {
    return this._state === InvoiceCollectionState.OPEN;
  }

  assertCanAllocate(): void {
    if (this._state === InvoiceCollectionState.VOID_PENDING) {
      throw new InvoicePaymentClosingException();
    }
    if (this._state === InvoiceCollectionState.VOIDED) {
      throw new InvoiceNotIssuedException();
    }
  }

  /**
   * Holds the invoice for a Tenancy cancellation. Refused when money was already
   * collected. Repeating the same cancellation is a no-op.
   */
  reserveVoid(cancellationId: Uuid, effectiveCollected: number): void {
    if (this._cancellationId === cancellationId && !this.canAllocate()) {
      return;
    }
    this.assertCanAllocate();
    if (effectiveCollected > 0) {
      throw new InvoiceHasReceiptsException();
    }
    this._state = InvoiceCollectionState.VOID_PENDING;
    this._cancellationId = cancellationId;
  }

  /**
   * Tenancy reports the cancellation outcome. Success voids the invoice; failure
   * reopens it so held money is allocated again. Repeating the same outcome is a no-op.
   */
  completeVoid(cancellationId: Uuid, succeeded: boolean): void {
    if (this._cancellationId !== cancellationId) {
      throw new VoidCancellationMismatchException(cancellationId);
    }
    const target = succeeded
      ? InvoiceCollectionState.VOIDED
      : InvoiceCollectionState.OPEN;
    if (this._state === target) {
      return;
    }
    if (this._state !== InvoiceCollectionState.VOID_PENDING) {
      throw new VoidCancellationMismatchException(cancellationId);
    }
    this._state = target;
  }
}
