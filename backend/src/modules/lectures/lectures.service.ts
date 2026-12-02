import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import type { Readable } from 'node:stream';
import { Lecture } from './entities/lecture.entity';
import { LectureAsset } from './entities/lecture-asset.entity';
import { LectureCoAuthor } from './entities/lecture-co-author.entity';
import { QuizQuestion } from './entities/quiz-question.entity';
import { Subsection } from '../lecture-bank/entities/subsection.entity';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums/user-role.enum';
import { LectureAssetKind } from './enums/lecture-asset-kind.enum';
import { LectureStatus } from './enums/lecture-status.enum';
import { LectureVisibility } from './enums/lecture-visibility.enum';
import { StorageService, UploadTicket } from '../storage/storage.service';
import { ConverterService } from '../storage/converter.service';
import { SearchService } from './search.service';
import { AssetConversionStatus } from './enums/asset-conversion-status.enum';
import {
  CreateLectureDto,
  RequestUploadDto,
  UpdateLectureDto,
} from './dto/lecture.dto';

/**
 * The PowerPoint types the converter will open. A deck uploaded as one of
 * these is stored as it came and a PDF is made from it; the PDF is what
 * learners are shown, and the original is what a co-author picks up to edit.
 */
const CONVERTIBLE = new Set([
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint',
  'application/vnd.oasis.opendocument.presentation',
]);

/**
 * What each kind of file may be, and how big.
 *
 * The viewer reads PDF and nothing else, so anything that is not already a PDF
 * has to be turned into one before a learner can read it — see
 * ConverterService, which is a whole separate Cloud Run service because
 * LibreOffice is most of a gigabyte and the API should not carry it.
 */
const RULES: Record<
  LectureAssetKind,
  { types: string[]; maxBytes: number; label: string }
> = {
  [LectureAssetKind.PRESENTATION]: {
    types: ['application/pdf', ...CONVERTIBLE],
    maxBytes: 200 * 1024 * 1024,
    label: 'a PDF or a PowerPoint deck',
  },
  [LectureAssetKind.VIDEO]: {
    types: ['video/mp4', 'video/quicktime'],
    maxBytes: 5 * 1024 * 1024 * 1024,
    label: 'an MP4 or MOV video',
  },
  [LectureAssetKind.TILE]: {
    types: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: 10 * 1024 * 1024,
    label: 'a JPEG, PNG or WebP image',
  },
  /**
   * WebVTT or SubRip, because those are what every captioning tool emits and
   * both carry the one thing a plain text transcript cannot: timings. Without
   * them there are no captions, no jumping to a moment, and no way to say
   * which line is being spoken. Browsers send either as text/plain or as
   * nothing at all, so the list is wider than it looks.
   */
  [LectureAssetKind.TRANSCRIPT]: {
    types: [
      'text/vtt',
      'text/plain',
      'application/x-subrip',
      'application/octet-stream',
    ],
    maxBytes: 5 * 1024 * 1024,
    label: 'a WebVTT (.vtt) or SubRip (.srt) transcript',
  },
};

@Injectable()
export class LecturesService {
  constructor(
    @InjectRepository(Lecture)
    private readonly lectures: Repository<Lecture>,
    @InjectRepository(LectureAsset)
    private readonly assets: Repository<LectureAsset>,
    @InjectRepository(Subsection)
    private readonly subsections: Repository<Subsection>,
    @InjectRepository(QuizQuestion)
    private readonly questions: Repository<QuizQuestion>,
    @InjectRepository(LectureCoAuthor)
    private readonly coAuthors: Repository<LectureCoAuthor>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly storage: StorageService,
    private readonly converter: ConverterService,
    private readonly config: ConfigService,
    private readonly search: SearchService,
  ) {}

  private readonly logger = new Logger(LecturesService.name);

  // --- Reading ----------------------------------------------------------------

  /**
   * What a learner sees: published lectures only, and of those, the ones their
   * institution is allowed to see. An author's own drafts are deliberately not
   * mixed in — the bank is the published library, and the drafts live on the
   * author's own screen.
   */
  async findPublished(
    viewer: User,
    filter: { subsectionId?: string; sectionId?: string; q?: string } = {},
  ): Promise<Lecture[]> {
    /**
     * A search narrows the list to what it is about, and orders it by how
     * well. Done before the query rather than after, so the shelf filters and
     * the institution rules still apply on top: searching is a way of finding
     * lectures you are allowed to see, never a way around that. See EYE-32.
     */
    let ranked: string[] | null = null;
    if (filter.q?.trim()) {
      ranked = await this.search.search(filter.q);
      if (ranked === null) {
        // No embeddings configured, or the query could not be embedded. Fall
        // back to matching words, which is what search was before any of this.
        ranked = await this.wordSearch(filter.q);
      }
      if (!ranked.length) return [];
    }

    const query = this.lectures
      .createQueryBuilder('lecture')
      .leftJoinAndSelect('lecture.assets', 'asset')
      .leftJoinAndSelect('lecture.author', 'author')
      .leftJoinAndSelect('lecture.createdBy', 'createdBy')
      .leftJoinAndSelect('lecture.institution', 'institution')
      .innerJoin('lecture.subsection', 'subsection')
      .where('lecture.status = :status', { status: LectureStatus.PUBLISHED })
      .orderBy('lecture.publishedAt', 'DESC');

    if (filter.subsectionId) {
      query.andWhere('lecture.subsectionId = :subsectionId', {
        subsectionId: filter.subsectionId,
      });
    } else if (filter.sectionId) {
      query.andWhere('subsection.sectionId = :sectionId', {
        sectionId: filter.sectionId,
      });
    }

    // A lecture kept for one institution is visible to that institution and to
    // the platform's own staff, who have to be able to see what is on the
    // platform in order to run it.
    if (viewer.role !== UserRole.SUPER_USER) {
      query.andWhere(
        '(lecture.visibility = :open OR lecture.institutionId = :institutionId)',
        {
          open: LectureVisibility.ALL_INSTITUTIONS,
          institutionId: viewer.institutionId ?? null,
        },
      );
    }

    if (ranked) {
      query.andWhere('lecture.id IN (:...ranked)', { ranked });
    }

    const found = await this.withQuestionCounts(await query.getMany());
    if (!ranked) return found;

    // Back into the order the search put them in: the database returned them
    // by publication date, which is the opposite of what was asked for.
    const rank = new Map(ranked.map((id, at) => [id, at]));
    return found.sort(
      (a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0),
    );
  }

  /**
   * What search was before meaning: the words, in the title and objectives.
   *
   * Kept as the fallback rather than removed, because an environment with no
   * embedding key — a laptop, a test, a deployment where the secret is not in
   * yet — should have a worse search, not a broken one.
   */
  private async wordSearch(term: string): Promise<string[]> {
    const text = term.trim();
    if (!text) return [];

    const rows = await this.lectures
      .createQueryBuilder('lecture')
      .select('lecture.id', 'id')
      .where('lecture.status = :status', { status: LectureStatus.PUBLISHED })
      .andWhere(
        `(lecture.title ILIKE :like OR array_to_string(lecture.objectives, ' ') ILIKE :like)`,
        { like: `%${text}%` },
      )
      .limit(50)
      .getRawMany<{ id: string }>();

    return rows.map((row) => row.id);
  }

  /**
   * Fills in `questionCount` for a list of lectures with one grouped query.
   *
   * The alternative — a count per lecture, or joining the questions in — is
   * either N+1 or dragging every option of every question across the wire so a
   * card can print a number.
   */
  private async withQuestionCounts(lectures: Lecture[]): Promise<Lecture[]> {
    if (lectures.length === 0) return lectures;

    const rows = await this.questions
      .createQueryBuilder('question')
      .select('question."lectureId"', 'lectureId')
      .addSelect('COUNT(*)', 'count')
      .where('question."lectureId" IN (:...ids)', {
        ids: lectures.map((lecture) => lecture.id),
      })
      .groupBy('question."lectureId"')
      .getRawMany<{ lectureId: string; count: string }>();

    const counts = new Map(rows.map((row) => [row.lectureId, Number(row.count)]));
    for (const lecture of lectures) {
      lecture.questionCount = counts.get(lecture.id) ?? 0;
    }
    return this.withCoAuthors(lectures);
  }

  /**
   * Fills in `coAuthors`, again with one query for the whole list rather than
   * one per lecture. Withdrawn credits are left out; outstanding invitations
   * are not, because the chip that says "Invited" is the point of them.
   */
  private async withCoAuthors(lectures: Lecture[]): Promise<Lecture[]> {
    if (lectures.length === 0) return lectures;

    const rows = await this.coAuthors.find({
      where: {
        lectureId: In(lectures.map((lecture) => lecture.id)),
        revokedAt: IsNull(),
      },
      relations: { user: { institution: true } },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });

    const byLecture = new Map<string, LectureCoAuthor[]>();
    for (const row of rows) {
      byLecture.set(row.lectureId, [...(byLecture.get(row.lectureId) ?? []), row]);
    }
    for (const lecture of lectures) {
      lecture.coAuthors = byLecture.get(lecture.id) ?? [];
    }
    return this.withTileUrls(lectures);
  }

  /**
   * Fills in `tileUrl` so a listing can show thumbnails.
   *
   * Signed in parallel rather than one after another: without a private key
   * the signer asks the IAM API each time, so a page of twenty lectures is
   * twenty round trips — concurrently that is about one trip's worth of wait,
   * sequentially it is twenty.
   *
   * A link that cannot be minted is left null. A missing thumbnail is a card
   * with a placeholder on it; a thrown error is a lecture bank that does not
   * load at all.
   */
  private async withTileUrls(lectures: Lecture[]): Promise<Lecture[]> {
    await Promise.all(
      lectures.map(async (lecture) => {
        const tile = lecture.assets?.find(
          (asset) =>
            asset.kind === LectureAssetKind.TILE && asset.uploadedAt !== null,
        );
        if (!tile) {
          lecture.tileUrl = null;
          return;
        }

        try {
          lecture.tileUrl = await this.storage.readUrl(
            tile.objectKey,
            tile.fileName,
          );
        } catch (error) {
          this.logger.warn(
            `Could not sign the tile for ${lecture.id}: ${String(error)}`,
          );
          lecture.tileUrl = null;
        }
      }),
    );
    return lectures;
  }

  /** The author's own lectures, drafts included. */
  async findMine(author: User): Promise<Lecture[]> {
    return this.withQuestionCounts(
      await this.lectures.find({
        where: { authorId: author.id },
        relations: { assets: true, author: true, createdBy: true, institution: true },
        order: { updatedAt: 'DESC' },
      }),
    );
  }

  async findOneFor(id: string, viewer: User): Promise<Lecture> {
    const lecture = await this.lectures.findOne({
      where: { id },
      relations: { assets: true, author: true, createdBy: true, institution: true },
    });
    if (!lecture) throw new NotFoundException('That lecture was not found');

    if (lecture.status === LectureStatus.DRAFT && !this.mayEdit(lecture, viewer)) {
      // Not 403: a draft should not be discoverable by poking at ids.
      throw new NotFoundException('That lecture was not found');
    }
    if (
      lecture.status === LectureStatus.PUBLISHED &&
      lecture.visibility === LectureVisibility.OWN_INSTITUTION &&
      viewer.role !== UserRole.SUPER_USER &&
      lecture.institutionId !== viewer.institutionId &&
      !this.mayEdit(lecture, viewer)
    ) {
      throw new NotFoundException('That lecture was not found');
    }

    const [withEverything] = await this.withQuestionCounts([lecture]);
    return withEverything;
  }

  // --- Writing ----------------------------------------------------------------

  async create(dto: CreateLectureDto, creator: User): Promise<Lecture> {
    await this.findSubsection(dto.subsectionId);

    // Themselves unless they say otherwise, because it almost always is.
    const author = dto.authorId
      ? await this.findAuthor(dto.authorId)
      : creator;

    const lecture = await this.lectures.save(
      this.lectures.create({
        subsectionId: dto.subsectionId,
        title: dto.title,
        objectives: dto.objectives ?? [],
        // Always, and no longer asked: a lecture in the bank is meant to be
        // read, and the toggle offered a choice whose answer was always the
        // same. The column stays in case institution-only sharing comes back
        // as a real feature with a real reason. See EYE-30.
        visibility: LectureVisibility.ALL_INSTITUTIONS,
        authorId: author.id,
        // The name on the title slide, defaulting to whoever is filing it.
        authorName:
          dto.authorName ?? `${creator.firstName} ${creator.lastName}`.trim(),
        createdById: creator.id,
        // Captured now rather than read from the author later: somebody who
        // moves institutions does not take their published lectures with them.
        // The author's institution, not the filer's — an administrator putting
        // up a colleague's deck is not offering it on their own behalf.
        institutionId: author.institutionId ?? null,
        status: LectureStatus.DRAFT,
      }),
    );

    return this.findOrFail(lecture.id);
  }

  async update(id: string, dto: UpdateLectureDto, editor: User): Promise<Lecture> {
    const lecture = await this.findOrFail(id);
    this.assertMayEdit(lecture, editor);

    if (dto.subsectionId && dto.subsectionId !== lecture.subsectionId) {
      await this.findSubsection(dto.subsectionId);
      lecture.subsectionId = dto.subsectionId;
    }
    if (dto.title !== undefined) lecture.title = dto.title;
    if (dto.objectives !== undefined) lecture.objectives = dto.objectives ?? [];
    if (dto.authorName !== undefined) lecture.authorName = dto.authorName;

    if (dto.authorId !== undefined && dto.authorId !== lecture.authorId) {
      const author = await this.findAuthor(dto.authorId);
      // One person, one credit: being the author and a co-author of the same
      // lecture would put their name on it twice and mean nothing extra.
      const alreadyCredited = await this.coAuthors.findOne({
        where: { lectureId: id, userId: author.id, revokedAt: IsNull() },
      });
      if (alreadyCredited) {
        throw new ConflictException(
          'They are already a co-author. Remove that credit first.',
        );
      }

      lecture.authorId = author.id;
      lecture.institutionId = author.institutionId ?? null;
    }

    await this.lectures.save(lecture);
    // The title and the objectives are most of what search knows about a
    // lecture, so a save is a reason to rebuild its index. Never awaited: an
    // author pressing Save should not wait on an embedding API, nor have
    // their save fail because one is down. See EYE-32.
    this.search.reindexInBackground(id);
    return this.findOrFail(id);
  }

  /** Somebody who can be named as an author: a real, finished account. */
  private async findAuthor(id: string): Promise<User> {
    const author = await this.users.findOne({ where: { id } });
    if (!author) throw new NotFoundException('That person was not found');
    return author;
  }

  /**
   * Publishing is the one transition with a precondition: the lecture is the
   * talk, so without the video there is nothing to publish.
   *
   * It used to be the deck. That was backwards — slides are a handout somebody
   * may or may not want to give out, and a lecture that is only slides is a
   * file, not a lecture. They stay optional, and so does the tile. Lectures
   * published before this rule keep their place in the bank: the rule is for
   * publishing from now on, not a reason to take down what people are already
   * reading. See EYE-26.
   */
  async publish(id: string, editor: User): Promise<Lecture> {
    const lecture = await this.findOrFail(id);
    this.assertMayEdit(lecture, editor);

    const video = lecture.assets?.find(
      (asset) => asset.kind === LectureAssetKind.VIDEO && asset.uploadedAt !== null,
    );
    if (!video) {
      throw new ConflictException(
        'Upload the video before publishing — it is the lecture.',
      );
    }

    const presentation = lecture.assets?.find(
      (asset) =>
        asset.kind === LectureAssetKind.PRESENTATION && asset.uploadedAt !== null,
    );
    // Only if there is one: a deck that is mid-conversion would publish as a
    // slides tab that cannot open, which is worse than no slides tab.
    if (presentation?.conversionStatus === AssetConversionStatus.PENDING) {
      throw new ConflictException(
        'The deck is still being turned into a PDF. Try again in a moment.',
      );
    }
    if (presentation?.conversionStatus === AssetConversionStatus.FAILED) {
      throw new ConflictException(
        'The deck could not be turned into a PDF. Fix it or remove it, then publish.',
      );
    }

    lecture.status = LectureStatus.PUBLISHED;
    lecture.publishedAt = lecture.publishedAt ?? new Date();
    await this.lectures.save(lecture);
    this.search.reindexInBackground(id);
    return this.findOrFail(id);
  }

  async unpublish(id: string, editor: User): Promise<Lecture> {
    const lecture = await this.findOrFail(id);
    this.assertMayEdit(lecture, editor);

    lecture.status = LectureStatus.DRAFT;
    await this.lectures.save(lecture);
    // Which clears its passages: a lecture taken out of the bank must stop
    // being findable, not merely stop being listed.
    this.search.reindexInBackground(id);
    return this.findOrFail(id);
  }

  async remove(id: string, editor: User): Promise<void> {
    const lecture = await this.findOrFail(id);
    this.assertMayEdit(lecture, editor);

    // The rows cascade; the objects do not. Postgres cannot reach into the
    // bucket, so the files go first and by hand.
    for (const asset of lecture.assets ?? []) {
      await this.storage.remove(asset.objectKey);
      // A converted deck leaves two objects behind, not one.
      if (asset.derivedObjectKey) await this.storage.remove(asset.derivedObjectKey);
    }
    await this.lectures.delete({ id });
  }

  // --- Files ------------------------------------------------------------------

  /**
   * Step one of an upload: check what they say they are sending, decide where
   * it goes, and hand back a URL the browser may PUT to. The row is written
   * now, with no `uploadedAt`, so that step two has something to confirm.
   */
  async requestUpload(
    id: string,
    kind: LectureAssetKind,
    dto: RequestUploadDto,
    editor: User,
  ): Promise<UploadTicket> {
    const lecture = await this.findOrFail(id);
    this.assertMayEdit(lecture, editor);

    const rules = RULES[kind];
    if (!rules.types.includes(dto.contentType)) {
      throw new BadRequestException(
        `The ${kind} has to be ${rules.label}. That file is ${dto.contentType}.`,
      );
    }
    if (dto.sizeBytes > rules.maxBytes) {
      throw new BadRequestException(
        `That file is larger than the ${this.megabytes(rules.maxBytes)} limit for ${kind}s.`,
      );
    }
    // Refused here rather than after the bytes are in the bucket: accepting a
    // deck nothing can convert would leave a lecture that can never be
    // published, and the author would not find out until they tried.
    if (CONVERTIBLE.has(dto.contentType) && !this.converter.isAvailable) {
      throw new BadRequestException(
        'PowerPoint uploads are not available here yet. Export the deck to PDF and upload that.',
      );
    }

    // The key is ours, never the client's: a name that came off the browser
    // could walk out of the lecture's own folder. The original name is kept as
    // a column, which is all it is needed for.
    const objectKey = `lectures/${lecture.id}/${kind}/${randomUUID()}${extname(dto.fileName).slice(0, 10)}`;
    const ticket = await this.storage.uploadUrl(objectKey, dto.contentType);

    const existing = await this.assets.findOne({
      where: { lectureId: id, kind },
    });
    if (existing) {
      // Replacing: the old object is only deleted once the new one is
      // confirmed, so a failed upload leaves the lecture as it was.
      existing.objectKey = objectKey;
      existing.fileName = dto.fileName;
      existing.contentType = dto.contentType;
      existing.sizeBytes = String(dto.sizeBytes);
      existing.uploadedAt = null;
      // The old PDF stays where it is until the new file is confirmed and
      // converted; `confirmUpload` is what clears it. Resetting the status now
      // would make the lecture unpublishable before the author has even
      // finished the upload they might abandon.
      existing.conversionStatus = AssetConversionStatus.NONE;
      existing.conversionError = null;
      await this.assets.save(existing);
    } else {
      await this.assets.save(
        this.assets.create({
          lectureId: id,
          kind,
          objectKey,
          fileName: dto.fileName,
          contentType: dto.contentType,
          sizeBytes: String(dto.sizeBytes),
          uploadedAt: null,
        }),
      );
    }

    return ticket;
  }

  /**
   * Step two: the browser says it finished. We check the bucket rather than
   * taking its word — a lecture pointing at an object that was never written
   * is worse than an upload the author can simply retry.
   */
  async confirmUpload(
    id: string,
    kind: LectureAssetKind,
    editor: User,
  ): Promise<Lecture> {
    const lecture = await this.findOrFail(id);
    this.assertMayEdit(lecture, editor);

    const asset = await this.assets.findOne({ where: { lectureId: id, kind } });
    if (!asset) throw new NotFoundException('No upload was started for that file');

    const stored = await this.storage.stat(asset.objectKey);
    if (!stored) {
      throw new ConflictException(
        'That file did not arrive. Try the upload again.',
      );
    }

    asset.sizeBytes = String(stored.size);
    asset.uploadedAt = new Date();

    // Whatever PDF the previous file left behind is now stale. Dropped here
    // rather than at request time, so an abandoned upload leaves the lecture
    // exactly as it was.
    const stalePdf = asset.derivedObjectKey;
    asset.derivedObjectKey = null;
    asset.conversionStatus = CONVERTIBLE.has(asset.contentType)
      ? AssetConversionStatus.PENDING
      : AssetConversionStatus.NONE;
    asset.conversionError = null;
    await this.assets.save(asset);

    if (stalePdf) await this.storage.remove(stalePdf);

    if (asset.conversionStatus === AssetConversionStatus.PENDING) {
      await this.convert(asset);
    }

    // A new deck or a new transcript is new text to search. The tile and the
    // video have nothing to say, so they are not worth an embedding bill.
    if (
      asset.kind === LectureAssetKind.PRESENTATION ||
      asset.kind === LectureAssetKind.TRANSCRIPT
    ) {
      this.search.reindexInBackground(id);
    }

    return this.findOrFail(id);
  }

  /**
   * Turn an uploaded deck into the PDF the viewer reads.
   *
   * Awaited rather than left running in the background: Cloud Run throttles an
   * instance's CPU between requests, so a promise left behind after the
   * response would crawl or stall. The author waits, and the screen says what
   * is happening.
   *
   * A failure is recorded, not thrown — the deck is in the bucket and the
   * author can retry without uploading it again, which is the whole reason the
   * status lives on the row.
   */
  private async convert(asset: LectureAsset): Promise<LectureAsset> {
    const bucket = this.config.get<string>('storage.bucket') ?? '';
    const targetKey = `${asset.objectKey.replace(/\.[^./]*$/, '')}.pdf`;

    try {
      const { sizeBytes } = await this.converter.toPdf(
        bucket,
        asset.objectKey,
        targetKey,
      );
      asset.derivedObjectKey = targetKey;
      asset.conversionStatus = AssetConversionStatus.READY;
      asset.conversionError = null;
      this.logger.log(
        `Converted ${asset.objectKey} to a ${this.megabytes(sizeBytes)} PDF`,
      );
    } catch (error) {
      asset.derivedObjectKey = null;
      asset.conversionStatus = AssetConversionStatus.FAILED;
      asset.conversionError =
        error instanceof Error ? error.message : 'The conversion failed';
      this.logger.warn(
        `Could not convert ${asset.objectKey}: ${asset.conversionError}`,
      );
    }

    return this.assets.save(asset);
  }

  /** Try a failed conversion again, without making them upload the deck twice. */
  async retryConversion(
    id: string,
    kind: LectureAssetKind,
    editor: User,
  ): Promise<Lecture> {
    const lecture = await this.findOrFail(id);
    this.assertMayEdit(lecture, editor);

    const asset = await this.assets.findOne({ where: { lectureId: id, kind } });
    if (!asset || !asset.uploadedAt) {
      throw new NotFoundException('There is no uploaded file to convert');
    }
    if (asset.conversionStatus === AssetConversionStatus.NONE) {
      throw new ConflictException('That file did not need converting');
    }
    if (asset.conversionStatus === AssetConversionStatus.READY) {
      return lecture;
    }

    await this.convert(asset);
    return this.findOrFail(id);
  }

  async removeAsset(
    id: string,
    kind: LectureAssetKind,
    editor: User,
  ): Promise<Lecture> {
    const lecture = await this.findOrFail(id);
    this.assertMayEdit(lecture, editor);

    if (kind === LectureAssetKind.VIDEO && lecture.status === LectureStatus.PUBLISHED) {
      throw new ConflictException(
        'A published lecture needs its video. Unpublish it first, or replace the file instead.',
      );
    }

    const asset = await this.assets.findOne({ where: { lectureId: id, kind } });
    if (!asset) return lecture;

    await this.storage.remove(asset.objectKey);
    if (asset.derivedObjectKey) await this.storage.remove(asset.derivedObjectKey);
    await this.assets.delete({ id: asset.id });
    return this.findOrFail(id);
  }

  /**
   * A short-lived link to read one file. This is how the viewer gets its bytes.
   *
   * For a converted deck this hands back the PDF, which is the thing anybody
   * can actually open. `original: true` asks for the deck as it was uploaded —
   * only for people who may edit the lecture, since it is the editable source
   * rather than the published reading copy.
   */
  async fileUrl(
    id: string,
    kind: LectureAssetKind,
    viewer: User,
    original = false,
  ): Promise<{ url: string; contentType: string }> {
    const lecture = await this.findOneFor(id, viewer);

    const asset = lecture.assets?.find(
      (candidate) => candidate.kind === kind && candidate.uploadedAt !== null,
    );
    if (!asset) throw new NotFoundException('This lecture has no such file');

    if (original) {
      this.assertMayEdit(lecture, viewer);
      return {
        url: await this.storage.readUrl(asset.objectKey, asset.fileName),
        contentType: asset.contentType,
      };
    }

    if (!asset.isReadable) {
      throw new ConflictException(
        asset.conversionStatus === AssetConversionStatus.PENDING
          ? 'That deck is still being turned into a PDF.'
          : 'That deck could not be turned into a PDF.',
      );
    }

    const converted = asset.derivedObjectKey !== null;
    return {
      url: await this.storage.readUrl(
        asset.readableKey,
        converted ? asset.fileName.replace(/\.[^./]*$/, '.pdf') : asset.fileName,
      ),
      contentType: converted ? 'application/pdf' : asset.contentType,
    };
  }

  /**
   * The readable file itself, streamed through the API.
   *
   * Same access rules as `fileUrl` — this is the other end of the same
   * decision, not a way around it. What changes is who fetches the bytes from
   * the store: us, over a connection we know works, instead of a browser that
   * may not be able to reach storage.googleapis.com at all. See EYE-24.
   */
  async fileContent(
    id: string,
    kind: LectureAssetKind,
    viewer: User,
    original = false,
  ): Promise<{
    stream: Readable;
    size: number;
    contentType: string;
    filename: string;
  }> {
    const lecture = await this.findOneFor(id, viewer);

    const asset = lecture.assets?.find(
      (candidate) => candidate.kind === kind && candidate.uploadedAt !== null,
    );
    if (!asset) throw new NotFoundException('This lecture has no such file');

    /**
     * The deck as it was uploaded, for anyone who can read the lecture.
     *
     * Not an author's privilege any more: a teacher who finds a good deck
     * wants to open it in PowerPoint and present it to their own residents,
     * with their own edits, and that is most of the point of a lecture bank.
     * See EYE-35. The video is deliberately not reachable this way.
     */
    if (original) {
      if (kind === LectureAssetKind.VIDEO) {
        throw new ForbiddenException('The video is for watching here.');
      }
      const { stream, size, contentType } = await this.storage.readStream(
        asset.objectKey,
      );
      return {
        stream,
        size,
        contentType: contentType ?? asset.contentType,
        filename: asset.fileName,
      };
    }

    if (!asset.isReadable) {
      throw new ConflictException(
        asset.conversionStatus === AssetConversionStatus.PENDING
          ? 'That deck is still being turned into a PDF.'
          : 'That deck could not be turned into a PDF.',
      );
    }

    const converted = asset.derivedObjectKey !== null;
    const { stream, size, contentType } = await this.storage.readStream(
      asset.readableKey,
    );

    return {
      stream,
      size,
      // The store's own answer is preferred: it is what the object actually
      // is, whereas the row records what the upload claimed it would be.
      contentType:
        contentType ?? (converted ? 'application/pdf' : asset.contentType),
      filename: converted
        ? asset.fileName.replace(/\.[^./]*$/, '.pdf')
        : asset.fileName,
    };
  }

  // --- Guards -----------------------------------------------------------------

  /**
   * The author, whoever filed it, and the administrators.
   *
   * Co-authors are deliberately not here: being credited on a lecture says who
   * worked on it, not who may change it. Widening that is a decision, not an
   * oversight, and it can be made later without anyone having quietly
   * rewritten somebody else's lecture in the meantime.
   */
  private mayEdit(lecture: Lecture, user: User): boolean {
    if (user.role === UserRole.SUPER_USER) return true;
    if (lecture.authorId === user.id) return true;
    // An administrator who names a colleague as the author does not thereby
    // lock themselves out of the lecture they just uploaded.
    if (lecture.createdById === user.id) return true;
    return (
      user.role === UserRole.PROGRAM_ADMINISTRATOR &&
      lecture.institutionId !== null &&
      lecture.institutionId === user.institutionId
    );
  }

  private assertMayEdit(lecture: Lecture, user: User): void {
    if (!this.mayEdit(lecture, user)) {
      throw new ForbiddenException('This lecture is not yours to edit');
    }
  }

  private async findOrFail(id: string): Promise<Lecture> {
    const lecture = await this.lectures.findOne({
      where: { id },
      relations: { assets: true, author: true, createdBy: true, institution: true },
    });
    if (!lecture) throw new NotFoundException('That lecture was not found');

    const [withCount] = await this.withQuestionCounts([lecture]);
    return withCount;
  }

  private async findSubsection(id: string): Promise<Subsection> {
    const subsection = await this.subsections.findOne({ where: { id } });
    if (!subsection) {
      throw new NotFoundException('That subsection was not found');
    }
    return subsection;
  }

  private megabytes(bytes: number): string {
    const mb = bytes / (1024 * 1024);
    return mb >= 1024 ? `${Math.round(mb / 1024)} GB` : `${Math.round(mb)} MB`;
  }
}
