import { Inject, Injectable, Logger } from '@nestjs/common';
import { INTERNAL_HTTP_DI_TOKEN } from 'shared/application/di-tokens';
import { PeerService } from 'shared/application/http/peer-service.enum';
import { PeerServiceRequestException } from 'shared/application/http/peer-service.exception';
import type { IInternalHttpClient } from 'shared/application/ports/internal-http-client.port';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InvoiceContext } from '../../application/models/invoice-context.model';
import { InvoiceContextReader } from '../../application/ports/invoice-context.reader';
import { InvoiceAction } from '../../domain/enums/invoice-action.enum';
import { InvoiceStatus } from '../../domain/enums/invoice-status.enum';
import { DependencyUnavailableException } from '../../domain/exceptions/dependency-unavailable.exception';
import { InvoiceNotFoundException } from '../../domain/exceptions/invoice-not-found.exception';
import { TenancyInvoiceContextResponse } from './tenancy-invoice-context.response';

const STATUSES = Object.values(InvoiceStatus) as string[];

@Injectable()
export class TenancyInvoiceContextReader implements InvoiceContextReader {
  private readonly logger = new Logger(TenancyInvoiceContextReader.name);

  constructor(
    @Inject(INTERNAL_HTTP_DI_TOKEN.CLIENT)
    private readonly http: IInternalHttpClient,
  ) {}

  async get(
    invoiceId: Uuid,
    actorId: Uuid,
    action: InvoiceAction,
  ): Promise<InvoiceContext> {
    let data: TenancyInvoiceContextResponse;
    try {
      data = await this.http.get<TenancyInvoiceContextResponse>(
        PeerService.TENANCY,
        `/internal/payment/invoices/${invoiceId}`,
        { query: { actorId, action } },
      );
    } catch (error) {
      if (
        error instanceof PeerServiceRequestException &&
        error.statusCode === 404
      ) {
        throw new InvoiceNotFoundException();
      }
      // Unavailable, or a 4xx caused by our own request: never the caller's fault.
      this.logger.warn(`Invoice context failed: ${(error as Error).message}`);
      throw new DependencyUnavailableException();
    }
    return this.toContext(data);
  }

  private toContext(data: TenancyInvoiceContextResponse): InvoiceContext {
    const total = /^[0-9]+$/.test(data?.totalAmount ?? '')
      ? Number(data.totalAmount)
      : NaN;
    if (
      !Number.isSafeInteger(total) ||
      !STATUSES.includes(data?.invoiceStatus)
    ) {
      this.logger.warn('Invoice context has an unexpected shape');
      throw new DependencyUnavailableException();
    }
    return {
      invoiceId: data.invoiceId as Uuid,
      totalAmount: total,
      invoiceStatus: data.invoiceStatus as InvoiceStatus,
      landlordId: data.landlordId as Uuid,
      tenantIds: (data.tenantIds ?? []) as Uuid[],
    };
  }
}
