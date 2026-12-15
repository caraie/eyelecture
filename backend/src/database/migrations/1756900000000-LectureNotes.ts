import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Somewhere for a learner to write while they watch.
 *
 * One row per learner per lecture, rewritten in place rather than appended to:
 * a notepad is a sheet you keep adding to, not a list of entries to manage.
 * The unique index is what makes "my notes on this lecture" a single thing the
 * API can put. See EYE-64.
 */
export class LectureNotes1756900000000 implements MigrationInterface {
  name = 'LectureNotes1756900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "lecture_notes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL,
        "lectureId" uuid NOT NULL,
        "body" text NOT NULL DEFAULT '',
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_lecture_notes" PRIMARY KEY ("id"),
        CONSTRAINT "FK_lecture_notes_user" FOREIGN KEY ("userId")
          REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "FK_lecture_notes_lecture" FOREIGN KEY ("lectureId")
          REFERENCES "lectures" ("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_lecture_notes_user_lecture"
      ON "lecture_notes" ("userId", "lectureId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "lecture_notes"`);
  }
}
