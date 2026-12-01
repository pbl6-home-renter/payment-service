import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateReceiptLedgerTables1796115031492 implements MigrationInterface {
  name = 'CreateReceiptLedgerTables1796115031492';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."invoice_collection_state_enum" AS ENUM('open', 'void_pending', 'voided')`,
    );
    await queryRunner.query(
      `CREATE TABLE "invoice_collection_locks" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "invoice_id" uuid NOT NULL, "landlord_id" uuid NOT NULL, "state" "public"."invoice_collection_state_enum" NOT NULL, "cancellation_id" uuid, CONSTRAINT "CHK_invoice_collection_locks_cancellation" CHECK (state = 'open' OR cancellation_id IS NOT NULL), CONSTRAINT "PK_c956707a7a02cf3250d58a362a6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoice_collection_locks_state_updated" ON "invoice_collection_locks"  ("state", "updated_at") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_invoice_collection_locks_invoice" ON "invoice_collection_locks"  ("invoice_id") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."ledger_entry_kind_enum" AS ENUM('allocation', 'adjustment')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."allocation_source_enum" AS ENUM('auto', 'manual_receipt', 'review')`,
    );
    await queryRunner.query(
      `CREATE TABLE "receipt_ledger_entries" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "receipt_id" uuid NOT NULL, "invoice_id" uuid NOT NULL, "landlord_id" uuid NOT NULL, "kind" "public"."ledger_entry_kind_enum" NOT NULL, "amount" bigint NOT NULL, "allocation_source" "public"."allocation_source_enum", "reason" text, "actor_id" uuid, "occurred_at" TIMESTAMP WITH TIME ZONE NOT NULL, "idempotency_key" uuid, "request_hash" character varying(64), CONSTRAINT "CHK_receipt_ledger_entries_adjustment" CHECK (kind <> 'adjustment' OR (amount <> 0 AND allocation_source IS NULL AND reason IS NOT NULL AND actor_id IS NOT NULL AND idempotency_key IS NOT NULL AND request_hash IS NOT NULL)), CONSTRAINT "CHK_receipt_ledger_entries_allocation" CHECK (kind <> 'allocation' OR (amount > 0 AND allocation_source IS NOT NULL AND idempotency_key IS NULL)), CONSTRAINT "PK_e3a7fcb0e84ad7cc5033319cd94" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_receipt_ledger_entries_receipt" ON "receipt_ledger_entries"  ("receipt_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_receipt_ledger_entries_invoice_occurred" ON "receipt_ledger_entries"  ("invoice_id", "occurred_at", "id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_receipt_ledger_entries_landlord_idempotency" ON "receipt_ledger_entries"  ("landlord_id", "idempotency_key") WHERE idempotency_key IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_receipt_ledger_entries_receipt_allocation" ON "receipt_ledger_entries"  ("receipt_id") WHERE kind = 'allocation'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."UQ_receipt_ledger_entries_receipt_allocation"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_receipt_ledger_entries_landlord_idempotency"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_receipt_ledger_entries_invoice_occurred"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_receipt_ledger_entries_receipt"`,
    );
    await queryRunner.query(`DROP TABLE "receipt_ledger_entries"`);
    await queryRunner.query(`DROP TYPE "public"."allocation_source_enum"`);
    await queryRunner.query(`DROP TYPE "public"."ledger_entry_kind_enum"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_invoice_collection_locks_invoice"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_invoice_collection_locks_state_updated"`,
    );
    await queryRunner.query(`DROP TABLE "invoice_collection_locks"`);
    await queryRunner.query(
      `DROP TYPE "public"."invoice_collection_state_enum"`,
    );
  }
}
