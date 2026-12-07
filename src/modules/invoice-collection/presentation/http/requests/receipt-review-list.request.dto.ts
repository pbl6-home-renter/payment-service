import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { InvoiceHistoryLimitConstant } from '../constants/invoice-history-limit.constant';

export class ReceiptReviewListRequestDto {
  @ApiPropertyOptional({
    type: String,
    description: 'Opaque cursor returned by the previous page.',
  })
  @ValidateIf((_request, value: unknown) => value !== undefined)
  @IsString({ message: 'INVALID_CURSOR' })
  cursor?: string;

  @ApiPropertyOptional({
    type: 'integer',
    default: InvoiceHistoryLimitConstant.DEFAULT,
    minimum: 1,
    maximum: InvoiceHistoryLimitConstant.MAX,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(InvoiceHistoryLimitConstant.MAX)
  limit: number = InvoiceHistoryLimitConstant.DEFAULT;
}
