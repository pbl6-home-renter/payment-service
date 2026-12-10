import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { formatOpsEvent } from 'modules/payment-ops/application/services/ops-event.formatter';
import { SEPAY_WEBHOOK_DI_TOKEN } from '../../../sepay-webhook.di-token';
import {
  SEPAY_WEBHOOK_SIGNATURE_HEADER,
  SEPAY_WEBHOOK_SIGNATURE_PATTERN,
  SEPAY_WEBHOOK_TIMESTAMP_HEADER,
  SEPAY_WEBHOOK_TIMESTAMP_PATTERN,
  SEPAY_WEBHOOK_TOLERANCE_SECONDS,
} from '../constants/sepay-webhook.constants';
import { SepayWebhookAuthFailure } from '../enums/sepay-webhook-auth-failure.enum';

@Injectable()
export class SepayWebhookAuthGuard implements CanActivate {
  private readonly logger = new Logger(SepayWebhookAuthGuard.name);

  constructor(
    @Inject(SEPAY_WEBHOOK_DI_TOKEN.SECRET) private readonly secret: string,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const signature = request.get(SEPAY_WEBHOOK_SIGNATURE_HEADER);
    const timestamp = request.get(SEPAY_WEBHOOK_TIMESTAMP_HEADER);
    if (
      !signature ||
      !SEPAY_WEBHOOK_SIGNATURE_PATTERN.test(signature) ||
      !timestamp ||
      !SEPAY_WEBHOOK_TIMESTAMP_PATTERN.test(timestamp)
    ) {
      throw this.reject(SepayWebhookAuthFailure.MISSING_HEADERS);
    }

    const signedAt = Number(timestamp);
    const now = Math.floor(Date.now() / 1000);
    if (
      !Number.isSafeInteger(signedAt) ||
      Math.abs(now - signedAt) > SEPAY_WEBHOOK_TOLERANCE_SECONDS
    ) {
      throw this.reject(SepayWebhookAuthFailure.EXPIRED_TIMESTAMP, {
        skew_s: Number.isSafeInteger(signedAt) ? now - signedAt : null,
      });
    }

    const rawBody: unknown = request.body ?? Buffer.alloc(0);
    if (!Buffer.isBuffer(rawBody)) {
      throw this.reject(SepayWebhookAuthFailure.NOT_RAW_BODY);
    }
    if (!this.secret.trim()) {
      this.logger.error(
        formatOpsEvent('sepay.webhook.auth_failed', {
          reason: SepayWebhookAuthFailure.SECRET_MISSING,
        }),
      );
      throw new ServiceUnavailableException({ code: 'DEPENDENCY_UNAVAILABLE' });
    }

    const expected = createHmac('sha256', this.secret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest();
    const provided = Buffer.from(signature.slice('sha256='.length), 'hex');
    if (!timingSafeEqual(expected, provided)) {
      throw this.reject(SepayWebhookAuthFailure.BAD_SIGNATURE);
    }

    return true;
  }

  /** Logs the reason only; header values and the body never reach the log. */
  private reject(
    reason: SepayWebhookAuthFailure,
    fields: Record<string, number | null> = {},
  ): UnauthorizedException {
    this.logger.warn(
      formatOpsEvent('sepay.webhook.auth_failed', { reason, ...fields }),
    );
    return new UnauthorizedException();
  }
}
