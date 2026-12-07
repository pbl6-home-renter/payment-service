import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSepayReconciliationState1796617093751 implements MigrationInterface {
  name = 'CreateSepayReconciliationState1796617093751';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "money_receipt_sepay_identities" ("provider_transaction_id" character varying(100) NOT NULL, "receipt_id" uuid NOT NULL, CONSTRAINT "PK_c35c0d1758aecf862e380ebd0d3" PRIMARY KEY ("provider_transaction_id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "sepay_reconciliation_checkpoints" ("provider_account_id" character varying(100) NOT NULL, "covered_through" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_dda04da169220e40274a0dece29" PRIMARY KEY ("provider_account_id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "money_receipt_sepay_identities" ADD CONSTRAINT "FK_febf866c83fe50ab6b29e8afaf8" FOREIGN KEY ("receipt_id") REFERENCES "money_receipts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "money_receipt_sepay_identities" DROP CONSTRAINT "FK_febf866c83fe50ab6b29e8afaf8"`,
    );
    await queryRunner.query(`DROP TABLE "sepay_reconciliation_checkpoints"`);
    await queryRunner.query(`DROP TABLE "money_receipt_sepay_identities"`);
  }
}
