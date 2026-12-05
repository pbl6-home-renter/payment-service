import { Inject } from '@nestjs/common';
import { QueryHandler, type IQueryHandler } from '@nestjs/cqrs';
import type { ReceivingConnection } from '../../../domain/entities/receiving-connection.entity';
import type { ReceivingConnectionRepository } from '../../../domain/repositories/receiving-connection.repository';
import { RECEIVING_CONNECTION_DI_TOKEN } from '../../../receiving-connection.di-token';
import { ReceivingAccountGetQuery } from './receiving-account-get.query';

@QueryHandler(ReceivingAccountGetQuery)
export class ReceivingAccountGetQueryHandler implements IQueryHandler<
  ReceivingAccountGetQuery,
  ReceivingConnection | null
> {
  constructor(
    @Inject(RECEIVING_CONNECTION_DI_TOKEN.REPOSITORY)
    private readonly connections: ReceivingConnectionRepository,
  ) {}

  execute(
    query: ReceivingAccountGetQuery,
  ): Promise<ReceivingConnection | null> {
    return this.connections.findActiveByLandlord(query.landlordId);
  }
}
