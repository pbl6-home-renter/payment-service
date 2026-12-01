import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMoneyReceiptsTable1796114178873 implements MigrationInterface {
  name = 'CreateMoneyReceiptsTable1796114178873';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."money_receipt_source_enum" AS ENUM('sepay', 'manual')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."money_receipt_method_enum" AS ENUM('sepay', 'cash', 'external_transfer')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."money_receipt_status_enum" AS ENUM('needs_review', 'allocated', 'quarantined')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."money_receipt_review_reason_enum" AS ENUM('unknown_code', 'unknown_account', 'invoice_void', 'invoice_closing', 'missing_source_key', 'ambiguous')`,
    );
    await queryRunner.query(
      `CREATE TABLE "money_receipts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "source" "public"."money_receipt_source_enum" NOT NULL, "method" "public"."money_receipt_method_enum" NOT NULL, "amount" bigint NOT NULL, "occurred_at" TIMESTAMP WITH TIME ZONE NOT NULL, "landlord_id" uuid, "receiving_connection_id" uuid, "source_key" character varying(255), "provider_transaction_id" character varying(100), "payment_code" character varying(50), "bank_code" character varying(20), "content" text, "note" text, "raw_payload" jsonb, "status" "public"."money_receipt_status_enum" NOT NULL, "review_reason" "public"."money_receipt_review_reason_enum", "candidate_invoice_id" uuid, "idempotency_key" uuid, "request_hash" character varying(64), "created_by_user_id" uuid, CONSTRAINT "CHK_money_receipts_manual_fields" CHECK (source <> 'manual' OR (landlord_id IS NOT NULL AND idempotency_key IS NOT NULL AND request_hash IS NOT NULL)), CONSTRAINT "CHK_money_receipts_sepay_fields" CHECK (source <> 'sepay' OR provider_transaction_id IS NOT NULL), CONSTRAINT "CHK_money_receipts_source_method" CHECK ((source = 'sepay' AND method = 'sepay') OR (source = 'manual' AND method IN ('cash', 'external_transfer'))), CONSTRAINT "CHK_money_receipts_amount" CHECK (amount > 0), CONSTRAINT "PK_117e7b7f532d3c6e78929f9ded1" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_money_receipts_candidate_invoice" ON "money_receipts"  ("candidate_invoice_id") WHERE candidate_invoice_id IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_money_receipts_landlord_status_occurred" ON "money_receipts"  ("landlord_id", "status", "occurred_at", "id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_money_receipts_landlord_idempotency" ON "money_receipts"  ("landlord_id", "idempotency_key") WHERE idempotency_key IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_money_receipts_provider_transaction" ON "money_receipts"  ("provider_transaction_id") WHERE provider_transaction_id IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_money_receipts_source_key" ON "money_receipts"  ("source_key") WHERE source_key IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."UQ_money_receipts_source_key"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_money_receipts_provider_transaction"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_money_receipts_landlord_idempotency"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_money_receipts_landlord_status_occurred"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_money_receipts_candidate_invoice"`,
    );
    await queryRunner.query(`DROP TABLE "money_receipts"`);
    await queryRunner.query(
      `DROP TYPE "public"."money_receipt_review_reason_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."money_receipt_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."money_receipt_method_enum"`);
    await queryRunner.query(`DROP TYPE "public"."money_receipt_source_enum"`);
  }
}
