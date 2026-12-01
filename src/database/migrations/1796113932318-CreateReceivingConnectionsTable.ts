import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateReceivingConnectionsTable1796113932318 implements MigrationInterface {
  name = 'CreateReceivingConnectionsTable1796113932318';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."payment_environment_enum" AS ENUM('sandbox')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."receiving_connection_status_enum" AS ENUM('active', 'monitored', 'closed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "receiving_connections" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "landlord_id" uuid NOT NULL, "environment" "public"."payment_environment_enum" NOT NULL, "provider_account_id" character varying(100) NOT NULL, "bank_code" character varying(20) NOT NULL, "account_number" character varying(50) NOT NULL, "account_name" character varying(255) NOT NULL, "status" "public"."receiving_connection_status_enum" NOT NULL, "monitor_until" TIMESTAMP WITH TIME ZONE, CONSTRAINT "CHK_receiving_connections_monitored" CHECK (status <> 'monitored' OR monitor_until IS NOT NULL), CONSTRAINT "PK_eff15f3709c2bf865a7b6389284" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_receiving_connections_status_monitor_until" ON "receiving_connections"  ("status", "monitor_until") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_receiving_connections_landlord" ON "receiving_connections"  ("landlord_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_receiving_connections_tracked_account" ON "receiving_connections"  ("environment", "provider_account_id") WHERE status IN ('active', 'monitored')`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_receiving_connections_active_landlord" ON "receiving_connections"  ("landlord_id") WHERE status = 'active'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."UQ_receiving_connections_active_landlord"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_receiving_connections_tracked_account"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_receiving_connections_landlord"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_receiving_connections_status_monitor_until"`,
    );
    await queryRunner.query(`DROP TABLE "receiving_connections"`);
    await queryRunner.query(
      `DROP TYPE "public"."receiving_connection_status_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."payment_environment_enum"`);
  }
}
