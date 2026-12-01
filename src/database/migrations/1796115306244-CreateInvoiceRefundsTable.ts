import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInvoiceRefundsTable1796115306244 implements MigrationInterface {
  name = 'CreateInvoiceRefundsTable1796115306244';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "invoice_refunds" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "invoice_id" uuid NOT NULL, "landlord_id" uuid NOT NULL, "amount" bigint NOT NULL, "occurred_at" TIMESTAMP WITH TIME ZONE NOT NULL, "actor_id" uuid NOT NULL, "reason" text NOT NULL, "idempotency_key" uuid NOT NULL, "request_hash" character varying(64) NOT NULL, CONSTRAINT "CHK_invoice_refunds_reason" CHECK (char_length(btrim(reason)) >= 1), CONSTRAINT "CHK_invoice_refunds_amount" CHECK (amount > 0), CONSTRAINT "PK_70b5e087580392d7cd530a7951b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoice_refunds_invoice_occurred" ON "invoice_refunds"  ("invoice_id", "occurred_at", "id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_invoice_refunds_landlord_idempotency" ON "invoice_refunds"  ("landlord_id", "idempotency_key") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."UQ_invoice_refunds_landlord_idempotency"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_invoice_refunds_invoice_occurred"`,
    );
    await queryRunner.query(`DROP TABLE "invoice_refunds"`);
  }
}
