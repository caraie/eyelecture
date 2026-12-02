import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Lecture } from './entities/lecture.entity';
import { LectureAsset } from './entities/lecture-asset.entity';
import { LectureAssetKind } from './enums/lecture-asset-kind.enum';
import { LectureStatus } from './enums/lecture-status.enum';
import { PassageSource } from './entities/lecture-passage.entity';
import { EmbeddingsService } from './embeddings.service';
import { ConverterService } from '../storage/converter.service';
import { StorageService } from '../storage/storage.service';

/**
 * Long enough to hold an idea, short enough that the match means something.
 * A whole hour in one vector is a vector that means "ophthalmology".
 */
const CHUNK_CHARS = 1200;
const CHUNK_OVERLAP = 150;

/** Past this, a lecture is contributing noise rather than content. */
const MAX_PASSAGES = 300;

interface Hit {
  lectureId: string;
  distance: number;
  text: string;
  source: PassageSource;
}

/**
 * What lectures are about, and finding them by it.
 *
 * Word matching answers the wrong question: "genetics of childhood glaucoma"
 * matches every lecture whose fortieth slide says glaucoma, in no useful
 * order. So each lecture is broken into passages, each passage is embedded,
 * and a query is embedded the same way and compared by distance. See EYE-32.
 *
 * Nothing here is required for the product to work. With no embedding key
 * configured, indexing is skipped and search falls back to matching words,
 * which is exactly what it did before. That is deliberate: a developer with no
 * API key should get a worse search, not a broken one.
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    @InjectRepository(Lecture)
    private readonly lectures: Repository<Lecture>,
    @InjectRepository(LectureAsset)
    private readonly assets: Repository<LectureAsset>,
    private readonly embeddings: EmbeddingsService,
    private readonly converter: ConverterService,
    private readonly storage: StorageService,
    private readonly config: ConfigService,
    private readonly db: DataSource,
  ) {}

  get isSemantic(): boolean {
    return this.embeddings.isAvailable;
  }

  // --- Searching --------------------------------------------------------------

  /**
   * Lecture ids, best first.
   *
   * Scored by the single best passage rather than by how many passages matched:
   * a lecture that answers the question in one paragraph is a better answer
   * than one that half-touches it in thirty, and counting would reward length.
   */
  async search(query: string, limit = 50): Promise<string[] | null> {
    const text = query.trim();
    if (!text) return null;

    const vector = await this.embeddings.embedOne(text).catch((error: unknown) => {
      // A key that has stopped working should not take search down with it.
      this.logger.error(`Could not embed a query: ${String(error)}`);
      return null;
    });
    if (!vector) return null;

    const rows = (await this.db.query(
      `
      SELECT DISTINCT ON (p."lectureId")
             p."lectureId", (p."embedding" <=> $1::vector) AS distance
      FROM "lecture_passages" p
      WHERE p."model" = $2
      ORDER BY p."lectureId", distance
      `,
      [this.toVector(vector), this.embeddings.model],
    )) as { lectureId: string; distance: string }[];

    return rows
      .map((row) => ({ id: row.lectureId, distance: Number(row.distance) }))
      // Cosine distance on these embeddings runs about 0.2 for a direct answer
      // and past 0.75 for things that merely share a field. The cut-off is
      // there so an unrelated query returns nothing rather than returning the
      // library in an arbitrary order, which looks like a broken search.
      .filter((row) => row.distance < 0.75)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, limit)
      .map((row) => row.id);
  }

  /** The passage that matched, for showing why a lecture is in the results. */
  async bestPassages(
    query: string,
    lectureIds: string[],
  ): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    if (!lectureIds.length) return found;

    const vector = await this.embeddings.embedOne(query).catch(() => null);
    if (!vector) return found;

    const rows = (await this.db.query(
      `
      SELECT DISTINCT ON (p."lectureId")
             p."lectureId", p."text", p."source",
             (p."embedding" <=> $1::vector) AS distance
      FROM "lecture_passages" p
      WHERE p."lectureId" = ANY($2::uuid[]) AND p."model" = $3
      ORDER BY p."lectureId", distance
      `,
      [this.toVector(vector), lectureIds, this.embeddings.model],
    )) as Hit[];

    for (const row of rows) found.set(row.lectureId, row.text);
    return found;
  }

  // --- Indexing ---------------------------------------------------------------

  /**
   * Rebuild one lecture's passages.
   *
   * Called after anything that changes what the lecture says, and deliberately
   * never awaited by the request that triggered it: an author pressing Save
   * should not wait on an embedding API, and a failure there must not fail
   * their save. See `reindexInBackground`.
   */
  async reindex(lectureId: string): Promise<void> {
    if (!this.embeddings.isAvailable) return;

    const lecture = await this.lectures.findOne({
      where: { id: lectureId },
      relations: { assets: true },
    });
    if (!lecture) return;

    // A draft is not searchable, so it is not indexed — and anything it had
    // from an earlier publish goes, or unpublishing would leave it findable.
    if (lecture.status !== LectureStatus.PUBLISHED) {
      await this.clear(lectureId);
      return;
    }

    const passages = await this.collect(lecture);
    if (!passages.length) {
      await this.clear(lectureId);
      return;
    }

    const vectors = await this.embeddings.embed(passages.map((p) => p.text));
    if (!vectors || vectors.length !== passages.length) {
      this.logger.warn(
        `Embedding returned ${vectors?.length ?? 0} vectors for ${passages.length} passages; leaving ${lectureId} as it was`,
      );
      return;
    }

    // Replaced rather than merged: working out which passages changed would
    // cost more than embedding them again, and a half-replaced index is the
    // kind of state nobody can reason about later.
    await this.db.transaction(async (manager) => {
      await manager.query(
        `DELETE FROM "lecture_passages" WHERE "lectureId" = $1`,
        [lectureId],
      );

      for (const [at, passage] of passages.entries()) {
        await manager.query(
          `
          INSERT INTO "lecture_passages"
            ("lectureId", "source", "sortOrder", "text", "embedding", "model")
          VALUES ($1, $2, $3, $4, $5::vector, $6)
          `,
          [
            lectureId,
            passage.source,
            at,
            passage.text,
            this.toVector(vectors[at]),
            this.embeddings.model,
          ],
        );
      }

      await manager.query(
        `UPDATE "lectures" SET "indexedAt" = now() WHERE "id" = $1`,
        [lectureId],
      );
    });

    this.logger.log(`Indexed ${passages.length} passages for ${lectureId}`);
  }

  /**
   * Start a reindex and return immediately.
   *
   * The caller is a request that has already done its real work; this is
   * bookkeeping that must not make the author wait, and must not turn an
   * embedding outage into a failed save.
   */
  reindexInBackground(lectureId: string): void {
    if (!this.embeddings.isAvailable) return;

    void this.reindex(lectureId).catch((error: unknown) => {
      this.logger.error(`Could not index ${lectureId}: ${String(error)}`);
    });
  }

  private async clear(lectureId: string): Promise<void> {
    await this.db.query(
      `DELETE FROM "lecture_passages" WHERE "lectureId" = $1`,
      [lectureId],
    );
    await this.db.query(
      `UPDATE "lectures" SET "indexedAt" = NULL WHERE "id" = $1`,
      [lectureId],
    );
  }

  /**
   * Everything a lecture says, in passages.
   *
   * The title and the objectives go in as one passage each and first: they are
   * the author's own summary, and the closest thing to an answer to "what is
   * this lecture about". The transcript and the slide text follow, chunked.
   */
  private async collect(
    lecture: Lecture,
  ): Promise<{ source: PassageSource; text: string }[]> {
    const passages: { source: PassageSource; text: string }[] = [];

    passages.push({ source: 'title', text: lecture.title });

    if (lecture.objectives?.length) {
      passages.push({
        source: 'objectives',
        text: `${lecture.title}. ${lecture.objectives.join('. ')}`,
      });
    }

    for (const chunk of this.chunk(await this.transcriptText(lecture))) {
      passages.push({ source: 'transcript', text: chunk });
    }

    for (const chunk of this.chunk(await this.slideText(lecture))) {
      passages.push({ source: 'slides', text: chunk });
    }

    return passages.slice(0, MAX_PASSAGES);
  }

  /** The spoken words, with the timing lines of the VTT or SRT taken out. */
  private async transcriptText(lecture: Lecture): Promise<string> {
    const asset = lecture.assets?.find(
      (candidate) =>
        candidate.kind === LectureAssetKind.TRANSCRIPT &&
        candidate.uploadedAt !== null,
    );
    if (!asset) return '';

    try {
      const { stream } = await this.storage.readStream(asset.objectKey);
      const chunks: Buffer[] = [];
      for await (const part of stream) chunks.push(Buffer.from(part));

      return Buffer.concat(chunks)
        .toString('utf8')
        .split(/\r?\n/)
        .filter(
          (line) =>
            line.trim() !== '' &&
            !line.includes('-->') &&
            !/^\d+$/.test(line.trim()) &&
            !/^(WEBVTT|NOTE|STYLE)/.test(line.trim()),
        )
        .map((line) => line.replace(/<[^>]*>/g, ''))
        .join(' ');
    } catch (error) {
      this.logger.warn(
        `Could not read the transcript of ${lecture.id}: ${String(error)}`,
      );
      return '';
    }
  }

  /** What the deck says, read out of the PDF by the converter. */
  private async slideText(lecture: Lecture): Promise<string> {
    const asset = lecture.assets?.find(
      (candidate) =>
        candidate.kind === LectureAssetKind.PRESENTATION &&
        candidate.uploadedAt !== null,
    );
    if (!asset?.isReadable) return '';

    const bucket = this.config.get<string>('STORAGE_BUCKET');
    if (!bucket) return '';

    return this.converter.toText(bucket, asset.readableKey);
  }

  /**
   * Split on sentence ends where there is one near the boundary, so a passage
   * does not begin mid-clause. Overlapping, because the sentence that answers
   * the question is as likely to sit across a boundary as anywhere else.
   */
  private chunk(text: string): string[] {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length < 40) return [];

    const chunks: string[] = [];
    let at = 0;

    while (at < clean.length) {
      let end = Math.min(at + CHUNK_CHARS, clean.length);

      if (end < clean.length) {
        const window = clean.slice(at, end);
        const stop = Math.max(
          window.lastIndexOf('. '),
          window.lastIndexOf('? '),
          window.lastIndexOf('! '),
        );
        if (stop > CHUNK_CHARS * 0.5) end = at + stop + 1;
      }

      chunks.push(clean.slice(at, end).trim());
      if (end >= clean.length) break;
      at = end - CHUNK_OVERLAP;
    }

    return chunks.filter((chunk) => chunk.length >= 40);
  }

  /** pgvector's own literal form. */
  private toVector(values: number[]): string {
    return `[${values.join(',')}]`;
  }
}
