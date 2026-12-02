import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Somewhere to put what a lecture is about.
 *
 * Searching by word match answers the wrong question: "genetics of childhood
 * glaucoma" matches every lecture whose fortieth slide happens to say
 * glaucoma, in no useful order. What a clinician types is a question, so the
 * index holds meaning rather than words — an embedding per passage, compared
 * by distance. See EYE-32.
 *
 * Per passage rather than per lecture: a lecture is an hour long and averaging
 * it into one vector loses the very thing being searched for. The passage that
 * matches is also what tells the reader why it matched.
 *
 * 1536 dimensions, which is text-embedding-3-small. The model is recorded on
 * every row because a different one produces vectors that cannot be compared
 * with these: the column is the only place that would otherwise say so, and
 * silently mixing two models would give wrong answers rather than errors.
 */
export class LectureSearch1756800000000 implements MigrationInterface {
  name = 'LectureSearch1756800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS vector`);

    await queryRunner.query(`
      CREATE TABLE "lecture_passages" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "lectureId" uuid NOT NULL,
        "source" character varying(20) NOT NULL,
        "sortOrder" integer NOT NULL DEFAULT 0,
        "text" text NOT NULL,
        "embedding" vector(1536) NOT NULL,
        "model" character varying(60) NOT NULL,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_lecture_passages" PRIMARY KEY ("id"),
        CONSTRAINT "FK_lecture_passages_lecture"
          FOREIGN KEY ("lectureId") REFERENCES "lectures"("id")
          ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_lecture_passages_lecture" ON "lecture_passages" ("lectureId")`,
    );

    // Cosine distance, matching how the embeddings are normalised. An HNSW
    // index rather than IVFFlat: it needs no training pass over existing rows,
    // which matters when the table starts empty and fills a lecture at a time.
    await queryRunner.query(`
      CREATE INDEX "IDX_lecture_passages_embedding"
      ON "lecture_passages"
      USING hnsw ("embedding" vector_cosine_ops)
    `);

    // When the index was last rebuilt for a lecture, so re-indexing can be
    // decided by looking at the lecture rather than by re-embedding everything
    // on every deploy.
    await queryRunner.query(
      `ALTER TABLE "lectures" ADD COLUMN "indexedAt" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "lectures" DROP COLUMN "indexedAt"`);
    await queryRunner.query(`DROP TABLE "lecture_passages"`);
    // The extension stays: something else in the database may be using it by
    // the time this is unwound, and dropping it would take their columns too.
  }
}
