import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddReceivingConnectionAccountNumberIndex1796200000000 implements MigrationInterface {
  name = 'AddReceivingConnectionAccountNumberIndex1796200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX "IDX_receiving_connections_tracked_account_number" ON "receiving_connections"  ("environment", "account_number") WHERE status IN ('active', 'monitored')`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_receiving_connections_tracked_account_number"`,
    );
  }
}
