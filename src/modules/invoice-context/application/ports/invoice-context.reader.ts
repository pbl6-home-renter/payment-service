import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceAction } from '../../domain/enums/invoice-action.enum';
import { InvoiceContext } from '../models/invoice-context.model';

export interface InvoiceContextReader {
  /**
   * Throws `InvoiceNotFoundException` when the invoice is missing or the actor may not
   * perform `action` (indistinguishable on purpose), and
   * `DependencyUnavailableException` when Tenancy cannot answer.
   */
  get(
    invoiceId: Uuid,
    actorId: Uuid,
    action: InvoiceAction,
  ): Promise<InvoiceContext>;
}
