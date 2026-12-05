import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { SEPAY_WEBHOOK_DI_TOKEN } from '../../../sepay-webhook.di-token';
import {
  SEPAY_WEBHOOK_SIGNATURE_HEADER,
  SEPAY_WEBHOOK_SIGNATURE_PATTERN,
  SEPAY_WEBHOOK_TIMESTAMP_HEADER,
  SEPAY_WEBHOOK_TIMESTAMP_PATTERN,
  SEPAY_WEBHOOK_TOLERANCE_SECONDS,
} from '../constants/sepay-webhook.constants';

@Injectable()
export class SepayWebhookAuthGuard implements CanActivate {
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
      throw new UnauthorizedException();
    }

    const signedAt = Number(timestamp);
    const now = Math.floor(Date.now() / 1000);
    if (
      !Number.isSafeInteger(signedAt) ||
      Math.abs(now - signedAt) > SEPAY_WEBHOOK_TOLERANCE_SECONDS
    ) {
      throw new UnauthorizedException();
    }

    const rawBody: unknown = request.body ?? Buffer.alloc(0);
    if (!Buffer.isBuffer(rawBody)) {
      throw new UnauthorizedException();
    }
    if (!this.secret.trim()) {
      throw new ServiceUnavailableException({ code: 'DEPENDENCY_UNAVAILABLE' });
    }

    const expected = createHmac('sha256', this.secret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest();
    const provided = Buffer.from(signature.slice('sha256='.length), 'hex');
    if (!timingSafeEqual(expected, provided)) {
      throw new UnauthorizedException();
    }

    return true;
  }
}
