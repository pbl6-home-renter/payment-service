import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { ApiExcludeController } from '@nestjs/swagger';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { InternalOnly } from 'shared/presentation/decorators/auth/internal-only.decorator';
import { ReceivingAccountGetQuery } from '../../../application/queries/receiving-account-get/receiving-account-get.query';
import { ReceivingConnection } from '../../../domain/entities/receiving-connection.entity';

@ApiExcludeController()
@InternalOnly()
@Controller('internal/payments/receiving-accounts')
export class ReceivingAccountInternalController {
  constructor(private readonly queries: QueryBus) {}

  @Get(':landlordId/exists')
  async exists(
    @Param('landlordId', ParseUUIDPipe) landlordId: Uuid,
  ): Promise<{ exists: boolean }> {
    const connection = await this.queries.execute<
      ReceivingAccountGetQuery,
      ReceivingConnection | null
    >(new ReceivingAccountGetQuery(landlordId));
    return { exists: connection !== null };
  }
}
