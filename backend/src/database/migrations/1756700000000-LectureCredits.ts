import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Three changes to what a lecture says about itself.
 *
 * Objectives become a list. They always were one — every author typed their
 * own dashes into a free-text box and the page showed whatever came out. The
 * existing text is split into lines, with any HTML the old editor left behind
 * stripped and its block tags treated as line breaks, so nothing anybody wrote
 * is lost in the move. A `text[]` rather than the comma-joined `simple-array`
 * the keywords column uses, because an objective may well contain a comma.
 *
 * The credited author becomes text. Most of the people named on these lectures
 * have no account here and may never have one, so `authorId` cannot carry the
 * credit; it goes on answering the different question of who may edit. Rows
 * are backfilled from the author account's name, which is what was being shown
 * until now.
 *
 * And a lecture can carry a transcript, which is a new value in the asset-kind
 * enum. Postgres will not add one inside a transaction that then uses it, so
 * the value is added in its own statement ahead of anything that refers to it.
 */
export class LectureCredits1756700000000 implements MigrationInterface {
  name = 'LectureCredits1756700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "lecture_asset_kind_enum" ADD VALUE IF NOT EXISTS 'transcript'`,
    );

    await queryRunner.query(
      `ALTER TABLE "lectures" ADD COLUMN "authorName" character varying(200)`,
    );
    await queryRunner.query(`
      UPDATE "lectures" AS l
      SET "authorName" = btrim(concat_ws(' ', u."firstName", u."lastName"))
      FROM "users" AS u
      WHERE u."id" = l."authorId"
        AND btrim(concat_ws(' ', u."firstName", u."lastName")) <> ''
    `);

    await queryRunner.query(
      `ALTER TABLE "lectures" ADD COLUMN "objectivePoints" text[] NOT NULL DEFAULT '{}'`,
    );
    // Block tags become line breaks first, then every remaining tag is dropped,
    // then the result is split and the blank lines thrown away. A lecture whose
    // objectives were one paragraph ends up with one objective, which is the
    // honest reading of what was there.
    await queryRunner.query(`
      UPDATE "lectures"
      SET "objectivePoints" = coalesce((
        SELECT array_agg(btrim(line) ORDER BY ordinality)
        FROM unnest(
          string_to_array(
            regexp_replace(
              regexp_replace("objectives", '</(li|p|div|br|h[1-6])\\s*/?>', E'\\n', 'gi'),
              '<[^>]*>', '', 'g'
            ),
            E'\\n'
          )
        ) WITH ORDINALITY AS t(line, ordinality)
        WHERE btrim(line) <> ''
      ), '{}')
      WHERE "objectives" IS NOT NULL AND btrim("objectives") <> ''
    `);

    await queryRunner.query(`ALTER TABLE "lectures" DROP COLUMN "objectives"`);
    await queryRunner.query(
      `ALTER TABLE "lectures" RENAME COLUMN "objectivePoints" TO "objectives"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // The list goes back to text with one objective per line. The original
    // markup is not recoverable, and pretending otherwise by wrapping the lines
    // in tags would invent markup nobody wrote.
    await queryRunner.query(
      `ALTER TABLE "lectures" RENAME COLUMN "objectives" TO "objectivePoints"`,
    );
    await queryRunner.query(`ALTER TABLE "lectures" ADD COLUMN "objectives" text`);
    await queryRunner.query(
      `UPDATE "lectures" SET "objectives" = array_to_string("objectivePoints", E'\\n')`,
    );
    await queryRunner.query(
      `ALTER TABLE "lectures" DROP COLUMN "objectivePoints"`,
    );
    await queryRunner.query(`ALTER TABLE "lectures" DROP COLUMN "authorName"`);
    // The enum value stays: Postgres cannot drop one, and a transcript row that
    // outlived this migration would have nothing to be.
  }
}
