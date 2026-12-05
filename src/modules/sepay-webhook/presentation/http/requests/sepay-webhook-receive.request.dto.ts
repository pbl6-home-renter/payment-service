import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Equals,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
  validateSync,
} from 'class-validator';
import type { SepayWebhookIncomingTransfer } from '../../../application/ports/sepay-webhook-ingest.port';

export class SepayWebhookReceiveRequestDto implements SepayWebhookIncomingTransfer {
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  id: number;

  @ApiProperty({ pattern: '\\S' })
  @IsString()
  @Matches(/\S/)
  gateway: string;

  @ApiProperty({ pattern: '\\S' })
  @IsString()
  @Matches(/\S/)
  accountNumber: string;

  @ApiProperty({ enum: ['in'] })
  @Equals('in')
  transferType: 'in';

  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: Number.MAX_SAFE_INTEGER,
  })
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  transferAmount: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  code?: string | null;

  @ApiPropertyOptional()
  @ValidateIf((_request, value: unknown) => value !== undefined)
  @IsString()
  referenceCode?: string;

  @ApiPropertyOptional()
  @ValidateIf((_request, value: unknown) => value !== undefined)
  @IsString()
  transactionDate?: string;

  @ApiPropertyOptional()
  @ValidateIf((_request, value: unknown) => value !== undefined)
  @IsString()
  content?: string;

  static parse(rawBody: unknown): SepayWebhookReceiveRequestDto {
    if (!Buffer.isBuffer(rawBody)) {
      throw new BadRequestException({ code: 'INVALID_JSON' });
    }

    let payload: unknown;
    try {
      payload = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(rawBody),
      );
    } catch {
      throw new BadRequestException({ code: 'INVALID_JSON' });
    }

    if (
      typeof payload !== 'object' ||
      payload === null ||
      Array.isArray(payload)
    ) {
      throw new BadRequestException({ code: 'INVALID_REQUEST_BODY' });
    }

    const transfer = payload as Record<string, unknown>;
    const request = Object.assign(new SepayWebhookReceiveRequestDto(), {
      id: transfer.id,
      gateway: transfer.gateway,
      accountNumber: transfer.accountNumber,
      transferType: transfer.transferType,
      transferAmount: transfer.transferAmount,
      code: transfer.code,
      referenceCode: transfer.referenceCode,
      transactionDate: transfer.transactionDate,
      content: transfer.content,
    });
    if (validateSync(request, { stopAtFirstError: true }).length > 0) {
      throw new UnprocessableEntityException();
    }

    return request;
  }
}
