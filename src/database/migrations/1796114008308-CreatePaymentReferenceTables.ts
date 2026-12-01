import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePaymentReferenceTables1796114008308 implements MigrationInterface {
  name = 'CreatePaymentReferenceTables1796114008308';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "payment_references" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "invoice_id" uuid NOT NULL, "landlord_id" uuid NOT NULL, "code" character varying(20) NOT NULL, CONSTRAINT "PK_30d52a35d1c46121bf1d33c20fc" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_payment_references_landlord" ON "payment_references"  ("landlord_id") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_payment_references_code" ON "payment_references"  ("code") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_payment_references_invoice" ON "payment_references"  ("invoice_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "payment_qr_issuances" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_deleted" boolean NOT NULL DEFAULT false, "payment_reference_id" uuid NOT NULL, "receiving_connection_id" uuid NOT NULL, "amount" bigint NOT NULL, "issued_by_user_id" uuid NOT NULL, CONSTRAINT "CHK_payment_qr_issuances_amount" CHECK (amount > 0), CONSTRAINT "PK_b6c9204f73740e73162ea878ab2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_payment_qr_issuances_connection" ON "payment_qr_issuances"  ("receiving_connection_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_payment_qr_issuances_reference_connection" ON "payment_qr_issuances"  ("payment_reference_id", "receiving_connection_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "payment_qr_issuances" ADD CONSTRAINT "FK_payment_qr_issuances_reference" FOREIGN KEY ("payment_reference_id") REFERENCES "payment_references"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payment_qr_issuances" DROP CONSTRAINT "FK_payment_qr_issuances_reference"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_payment_qr_issuances_reference_connection"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_payment_qr_issuances_connection"`,
    );
    await queryRunner.query(`DROP TABLE "payment_qr_issuances"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_payment_references_invoice"`,
    );
    await queryRunner.query(`DROP INDEX "public"."UQ_payment_references_code"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_payment_references_landlord"`,
    );
    await queryRunner.query(`DROP TABLE "payment_references"`);
  }
}
