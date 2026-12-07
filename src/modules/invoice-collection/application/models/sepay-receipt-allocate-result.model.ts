import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { ReceiptAllocationOutcome } from '../../domain/enums/receipt-allocation-outcome.enum';

export interface SepayReceiptAllocateResult {
  receiptId: Uuid;
  outcome: ReceiptAllocationOutcome;
}
