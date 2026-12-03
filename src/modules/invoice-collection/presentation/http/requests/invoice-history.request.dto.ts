import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { InvoiceHistoryLimitConstant } from '../constants/invoice-history-limit.constant';

export class InvoiceHistoryRequestDto {
  @ApiPropertyOptional({
    description: 'Opaque cursor returned by the previous page.',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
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
