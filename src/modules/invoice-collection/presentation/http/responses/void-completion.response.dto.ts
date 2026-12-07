import { ApiProperty } from '@nestjs/swagger';
import type { VoidCompletionResult } from '../../../application/models/void-completion-result.model';
import { VoidCompletionStatus } from '../../../domain/enums/void-completion-status.enum';

export class VoidCompletionResponseDto {
  @ApiProperty({ enum: VoidCompletionStatus })
  status: VoidCompletionStatus;

  static fromResult(result: VoidCompletionResult): VoidCompletionResponseDto {
    return { status: result.status };
  }
}
