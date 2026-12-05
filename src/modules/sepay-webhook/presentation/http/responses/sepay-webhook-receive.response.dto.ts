import { ApiProperty } from '@nestjs/swagger';

export class SepayWebhookReceiveResponseDto {
  @ApiProperty({ type: 'boolean', enum: [true] })
  readonly success = true;
}
