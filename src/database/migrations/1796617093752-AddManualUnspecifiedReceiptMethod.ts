import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddManualUnspecifiedReceiptMethod1796617093752 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TYPE money_receipt_method_enum ADD VALUE 'manual_unspecified'",
    );
    await queryRunner.query(`ALTER TABLE money_receipts DROP CONSTRAINT "CHK_money_receipts_source_method",
      ADD CONSTRAINT "CHK_money_receipts_source_method" CHECK (
        (source = 'sepay' AND method = 'sepay') OR
        (source = 'manual' AND method::text IN ('cash', 'external_transfer', 'manual_unspecified')))`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE money_receipts DROP CONSTRAINT "CHK_money_receipts_source_method"',
    );
    await queryRunner.query(
      "CREATE TYPE previous_money_receipt_method_enum AS ENUM ('sepay', 'cash', 'external_transfer')",
    );
    await queryRunner.query(
      'ALTER TABLE money_receipts ALTER COLUMN method TYPE previous_money_receipt_method_enum USING method::text::previous_money_receipt_method_enum',
    );
    await queryRunner.query('DROP TYPE money_receipt_method_enum');
    await queryRunner.query(
      'ALTER TYPE previous_money_receipt_method_enum RENAME TO money_receipt_method_enum',
    );
    await queryRunner.query(`ALTER TABLE money_receipts ADD CONSTRAINT "CHK_money_receipts_source_method"
      CHECK ((source = 'sepay' AND method = 'sepay') OR (source = 'manual' AND method IN ('cash', 'external_transfer')))`);
  }
}
