import {
  BadRequestException,
  InternalServerErrorException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { raw, type RequestHandler } from 'express';
import { SEPAY_WEBHOOK_BODY_LIMIT_BYTES } from '../constants/sepay-webhook.constants';

const readRawBody = raw({
  type: () => true,
  limit: SEPAY_WEBHOOK_BODY_LIMIT_BYTES,
  inflate: false,
});

export const sepayWebhookRawBody: RequestHandler = (
  request,
  response,
  next,
) => {
  readRawBody(request, response, (error?: unknown) => {
    if (!error) {
      next();
      return;
    }

    // Parser errors can include request data. Forward only a fixed exception.
    const status =
      typeof error === 'object' && 'status' in error ? error.status : undefined;
    switch (status) {
      case 400:
        next(new BadRequestException());
        break;
      case 413:
        next(new PayloadTooLargeException());
        break;
      case 415:
        next(new UnsupportedMediaTypeException());
        break;
      default:
        next(new InternalServerErrorException());
    }
  });
};
