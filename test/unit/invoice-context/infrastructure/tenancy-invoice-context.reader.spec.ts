import { DependencyUnavailableException } from 'modules/invoice-context/domain/exceptions/dependency-unavailable.exception';
import { InvoiceAction } from 'modules/invoice-context/domain/enums/invoice-action.enum';
import { InvoiceStatus } from 'modules/invoice-context/domain/enums/invoice-status.enum';
import { InvoiceNotFoundException } from 'modules/invoice-context/domain/exceptions/invoice-not-found.exception';
import { TenancyInvoiceContextReader } from 'modules/invoice-context/infrastructure/http/tenancy-invoice-context.reader';
import { PeerService } from 'shared/application/http/peer-service.enum';
import {
  PeerServiceRequestException,
  PeerServiceUnavailableException,
} from 'shared/application/http/peer-service.exception';
import type { IInternalHttpClient } from 'shared/application/ports/internal-http-client.port';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

const invoiceId = generateUuid();
const actorId = generateUuid();
const landlordId = generateUuid();

function tenancyData(overrides: Record<string, unknown> = {}) {
  return {
    invoiceId,
    totalAmount: '3000000',
    invoiceStatus: 'issued',
    landlordId,
    tenantIds: [],
    tenantSnapshotAvailable: true,
    ...overrides,
  };
}

describe('TenancyInvoiceContextReader', () => {
  let http: jest.Mocked<IInternalHttpClient>;
  let reader: TenancyInvoiceContextReader;

  beforeEach(() => {
    http = { get: jest.fn().mockResolvedValue(tenancyData()) };
    reader = new TenancyInvoiceContextReader(http);
  });

  it('calls the internal endpoint with the actor and action', async () => {
    const result = await reader.get(invoiceId, actorId, InvoiceAction.READ);

    expect(http.get).toHaveBeenCalledWith(
      PeerService.TENANCY,
      `/internal/payment/invoices/${invoiceId}`,
      { query: { actorId, action: InvoiceAction.READ } },
    );
    expect(result).toEqual({
      invoiceId,
      totalAmount: 3_000_000,
      invoiceStatus: InvoiceStatus.ISSUED,
      landlordId,
      tenantIds: [],
    });
  });

  it('maps Tenancy 404 to INVOICE_NOT_FOUND', async () => {
    http.get.mockRejectedValue(
      new PeerServiceRequestException(
        PeerService.TENANCY,
        404,
        'INVOICE_NOT_FOUND',
      ),
    );

    await expect(
      reader.get(invoiceId, actorId, InvoiceAction.READ),
    ).rejects.toBeInstanceOf(InvoiceNotFoundException);
  });

  it.each([
    [
      'unavailable',
      new PeerServiceUnavailableException(PeerService.TENANCY, 'timeout'),
    ],
    [
      'a 422 from our own query',
      new PeerServiceRequestException(
        PeerService.TENANCY,
        422,
        'VALIDATION_FAILED',
      ),
    ],
  ])('fails closed when Tenancy is %s', async (_name, error) => {
    http.get.mockRejectedValue(error);

    await expect(
      reader.get(invoiceId, actorId, InvoiceAction.READ),
    ).rejects.toBeInstanceOf(DependencyUnavailableException);
  });

  it.each([
    ['a non-integer total', { totalAmount: '3000000.5' }],
    ['an unknown status', { invoiceStatus: 'archived' }],
  ])('fails closed on %s', async (_name, overrides) => {
    http.get.mockResolvedValue(tenancyData(overrides));

    await expect(
      reader.get(invoiceId, actorId, InvoiceAction.READ),
    ).rejects.toBeInstanceOf(DependencyUnavailableException);
  });
});
