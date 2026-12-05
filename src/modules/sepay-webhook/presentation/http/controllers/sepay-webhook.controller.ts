import {
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnsupportedMediaTypeException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from 'shared/presentation/decorators/auth/access-control.decorators';
import {
  SEPAY_WEBHOOK_PATH,
  SEPAY_WEBHOOK_SIGNATURE_HEADER,
  SEPAY_WEBHOOK_SIGNATURE_PATTERN,
  SEPAY_WEBHOOK_TIMESTAMP_HEADER,
  SEPAY_WEBHOOK_TIMESTAMP_PATTERN,
} from '../constants/sepay-webhook.constants';
import { SepayWebhookAuthGuard } from '../guards/sepay-webhook-auth.guard';
import { SepayWebhookReceiveRequestDto } from '../requests/sepay-webhook-receive.request.dto';
import { SepayWebhookReceiveResponseDto } from '../responses/sepay-webhook-receive.response.dto';
import { SepayWebhookReceiveService } from '../services/sepay-webhook-receive.service';

@ApiTags('Billing')
@Controller(SEPAY_WEBHOOK_PATH)
export class SepayWebhookController {
  constructor(private readonly receiver: SepayWebhookReceiveService) {}

  @Post()
  @Public()
  @UseGuards(SepayWebhookAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'postSePayTestModeWebhook',
    summary: 'Receive a SePay Test Mode incoming transaction',
    description:
      'Verify HMAC-SHA256 over the timestamp, a period, and the exact raw body before parsing. Acknowledge after receipt storage or confirmation of a durable duplicate.',
    security: [],
  })
  @ApiHeader({
    name: SEPAY_WEBHOOK_SIGNATURE_HEADER,
    required: true,
    schema: { type: 'string', pattern: SEPAY_WEBHOOK_SIGNATURE_PATTERN.source },
  })
  @ApiHeader({
    name: SEPAY_WEBHOOK_TIMESTAMP_HEADER,
    required: true,
    schema: { type: 'string', pattern: SEPAY_WEBHOOK_TIMESTAMP_PATTERN.source },
  })
  @ApiConsumes('application/json')
  @ApiBody({ type: SepayWebhookReceiveRequestDto })
  @ApiOkResponse({
    type: SepayWebhookReceiveResponseDto,
    description: 'Persisted or already received',
  })
  @ApiResponse({ status: 400, description: 'Malformed JSON or request body' })
  @ApiResponse({
    status: 401,
    description: 'Missing, expired, or invalid signature',
  })
  @ApiResponse({ status: 413, description: 'Body exceeds 16 KiB' })
  @ApiResponse({
    status: 415,
    description: 'Unsupported content type or content encoding',
  })
  @ApiResponse({
    status: 422,
    description: 'Invalid incoming transaction payload',
  })
  @ApiResponse({ status: 500, description: 'Durable persistence failed' })
  @ApiResponse({
    status: 503,
    description: 'Webhook secret or receipt ingest is unavailable',
  })
  async receive(
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (request.is('application/json') === false) {
      throw new UnsupportedMediaTypeException();
    }
    await this.receiver.receive(
      SepayWebhookReceiveRequestDto.parse(request.body),
    );
    response.json(new SepayWebhookReceiveResponseDto());
  }
}
