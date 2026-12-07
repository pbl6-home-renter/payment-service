import type { Uuid } from 'shared/domain/value-objects/uuid.vo';
import type { PaymentReference } from 'modules/payment-reference/domain/entities/payment-reference.entity';
import type { ReceivingConnection } from 'modules/receiving-connection/domain/entities/receiving-connection.entity';
import type { PaymentCodeExtraction } from './payment-code-extraction.model';

/** What Payment knows about a SePay receipt before asking Tenancy about the invoice. */
export interface ReceiptReferenceFacts {
  extraction: PaymentCodeExtraction;
  /** Reference owning the extracted code, if any. */
  reference: PaymentReference | null;
  /** Connection that received the money. */
  connection: ReceivingConnection | null;
  receiptLandlordId: Uuid | null;
  /** The code was printed on a QR pointing at this connection. */
  issuedToConnection: boolean;
  now: Date;
}
