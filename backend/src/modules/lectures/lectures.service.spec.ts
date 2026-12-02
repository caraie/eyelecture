import { Readable } from 'node:stream';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { LecturesService } from './lectures.service';
import { Lecture } from './entities/lecture.entity';
import { LectureAsset } from './entities/lecture-asset.entity';
import { QuizQuestion } from './entities/quiz-question.entity';
import { LectureCoAuthor } from './entities/lecture-co-author.entity';
import { Subsection } from '../lecture-bank/entities/subsection.entity';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums/user-role.enum';
import { LectureAssetKind } from './enums/lecture-asset-kind.enum';
import { LectureStatus } from './enums/lecture-status.enum';
import { LectureVisibility } from './enums/lecture-visibility.enum';
import { StorageService } from '../storage/storage.service';
import { SearchService } from './search.service';
import { ConverterService } from '../storage/converter.service';
import { ConfigService } from '@nestjs/config';
import { AssetConversionStatus } from './enums/asset-conversion-status.enum';

const MONTEFIORE = 'inst-montefiore';
const STANFORD = 'inst-stanford';

const makeUser = (overrides: Partial<User> = {}): User =>
  ({
    id: 'user-author',
    role: UserRole.ATTENDING_PHYSICIAN,
    institutionId: MONTEFIORE,
    firstName: 'Ada',
    lastName: 'Lovelace',
    ...overrides,
  }) as User;

/**
 * A real entity instance, not an object literal: `readableKey` and
 * `isReadable` are getters on the class, and a cast literal would silently
 * have neither.
 */
const makeAsset = (overrides: Partial<LectureAsset> = {}): LectureAsset => {
  const asset = new LectureAsset();
  Object.assign(asset, {
    id: 'asset-1',
    lectureId: 'lec-1',
    kind: LectureAssetKind.PRESENTATION,
    objectKey: 'lectures/lec-1/presentation/abc.pdf',
    fileName: 'slides.pdf',
    contentType: 'application/pdf',
    sizeBytes: '1024',
    uploadedAt: new Date(),
    derivedObjectKey: null,
    conversionStatus: AssetConversionStatus.NONE,
    conversionError: null,
    createdAt: new Date(),
    ...overrides,
  });
  return asset;
};

const PPTX =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

const makeLecture = (overrides: Partial<Lecture> = {}): Lecture =>
  ({
    id: 'lec-1',
    subsectionId: 'sub-1',
    title: 'Angle closure',
    objectives: null,
    keywords: [],
    authorId: 'user-author',
    institutionId: MONTEFIORE,
    visibility: LectureVisibility.ALL_INSTITUTIONS,
    status: LectureStatus.DRAFT,
    publishedAt: null,
    assets: [],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  }) as Lecture;

describe('LecturesService', () => {
  let service: LecturesService;
  let lectures: Record<string, jest.Mock>;
  let assets: Record<string, jest.Mock>;
  let subsections: Record<string, jest.Mock>;
  let questions: Record<string, jest.Mock>;
  let coAuthors: Record<string, jest.Mock>;
  let users: Record<string, jest.Mock>;
  let storage: Record<string, jest.Mock>;
  let converter: { isAvailable: boolean; toPdf: jest.Mock };

  beforeEach(async () => {
    lectures = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(makeLecture()),
      create: jest.fn((data: object) => data),
      save: jest.fn((data: object) => Promise.resolve(makeLecture(data))),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn(),
    };
    assets = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((data: object) => data),
      save: jest.fn((data: object) => Promise.resolve(makeAsset(data))),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    subsections = { findOne: jest.fn().mockResolvedValue({ id: 'sub-1' }) };
    // Likewise only read to decorate a lecture with who is credited on it,
    // and to check that a named author is not already a co-author.
    coAuthors = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
    };
    users = {
      findOne: jest.fn().mockResolvedValue({
        id: 'user-sally',
        firstName: 'Sally',
        lastName: 'Chen',
        institutionId: MONTEFIORE,
      } as User),
    };
    // Only used to count each lecture's questions; no test here asserts on it,
    // so an empty result is enough — every lecture comes back with zero.
    questions = {
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([]),
      })),
    };
    storage = {
      uploadUrl: jest.fn().mockResolvedValue({
        url: 'https://storage.test/put',
        headers: { 'Content-Type': 'application/pdf' },
        expiresAt: new Date(),
      }),
      readUrl: jest.fn().mockResolvedValue('https://storage.test/get'),
      readStream: jest.fn().mockResolvedValue({
        stream: Readable.from([Buffer.from('%PDF-1.7')]),
        size: 2048,
        contentType: 'application/pdf',
      }),
      stat: jest.fn().mockResolvedValue({ size: 2048 }),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    converter = {
      isAvailable: true,
      toPdf: jest
        .fn()
        .mockImplementation((_bucket: string, _source: string, target: string) =>
          Promise.resolve({ targetKey: target, sizeBytes: 1024 }),
        ),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        LecturesService,
        { provide: getRepositoryToken(Lecture), useValue: lectures },
        { provide: getRepositoryToken(LectureAsset), useValue: assets },
        { provide: getRepositoryToken(Subsection), useValue: subsections },
        { provide: getRepositoryToken(QuizQuestion), useValue: questions },
        { provide: getRepositoryToken(LectureCoAuthor), useValue: coAuthors },
        { provide: getRepositoryToken(User), useValue: users },
        { provide: StorageService, useValue: storage },
        { provide: ConverterService, useValue: converter },
        // Indexing is fire-and-forget bookkeeping; nothing here asserts on it,
        // and a real one would want a database and an API key.
        {
          provide: SearchService,
          useValue: {
            search: jest.fn().mockResolvedValue(null),
            reindexInBackground: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('test-bucket') },
        },
      ],
    }).compile();

    service = moduleRef.get(LecturesService);
  });

  describe('create', () => {
    it('starts as a draft and keeps the author’s institution', async () => {
      await service.create(
        { subsectionId: 'sub-1', title: 'Angle closure' },
        makeUser(),
      );

      expect(lectures.create).toHaveBeenCalledWith(
        expect.objectContaining({
          status: LectureStatus.DRAFT,
          authorId: 'user-author',
          institutionId: MONTEFIORE,
        }),
      );
    });

    it('refuses a subsection that does not exist', async () => {
      subsections.findOne.mockResolvedValue(null);

      await expect(
        service.create({ subsectionId: 'nope', title: 'X' }, makeUser()),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('requestUpload', () => {
    it('refuses a presentation that is neither a PDF nor a deck', async () => {
      await expect(
        service.requestUpload(
          'lec-1',
          LectureAssetKind.PRESENTATION,
          {
            fileName: 'slides.key',
            contentType: 'application/x-iwork-keynote-sffkey',
            sizeBytes: 1024,
          },
          makeUser(),
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('takes a PowerPoint deck now that something can convert it', async () => {
      await expect(
        service.requestUpload(
          'lec-1',
          LectureAssetKind.PRESENTATION,
          {
            fileName: 'slides.pptx',
            contentType:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            sizeBytes: 1024,
          },
          makeUser(),
        ),
      ).resolves.toBeDefined();
    });

    it('refuses a deck where there is no converter, rather than later', async () => {
      converter.isAvailable = false;

      await expect(
        service.requestUpload(
          'lec-1',
          LectureAssetKind.PRESENTATION,
          {
            fileName: 'slides.pptx',
            contentType:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            sizeBytes: 1024,
          },
          makeUser(),
        ),
      ).rejects.toThrow(/Export the deck to PDF/);
    });

    it('refuses a video over the size limit', async () => {
      await expect(
        service.requestUpload(
          'lec-1',
          LectureAssetKind.VIDEO,
          {
            fileName: 'talk.mp4',
            contentType: 'video/mp4',
            sizeBytes: 6 * 1024 * 1024 * 1024,
          },
          makeUser(),
        ),
      ).rejects.toThrow(/larger than/);
    });

    it('builds the key itself rather than trusting the file name', async () => {
      await service.requestUpload(
        'lec-1',
        LectureAssetKind.PRESENTATION,
        {
          fileName: '../../etc/passwd.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1024,
        },
        makeUser(),
      );

      const [key] = storage.uploadUrl.mock.calls[0];
      expect(key).toMatch(/^lectures\/lec-1\/presentation\/[0-9a-f-]+\.pdf$/);
      expect(key).not.toContain('..');
    });

    it('leaves the old file in place until the new one is confirmed', async () => {
      assets.findOne.mockResolvedValue(
        makeAsset({ objectKey: 'lectures/lec-1/presentation/old.pdf' }),
      );

      await service.requestUpload(
        'lec-1',
        LectureAssetKind.PRESENTATION,
        { fileName: 'new.pdf', contentType: 'application/pdf', sizeBytes: 10 },
        makeUser(),
      );

      expect(storage.remove).not.toHaveBeenCalled();
      expect(assets.save).toHaveBeenCalledWith(
        expect.objectContaining({ uploadedAt: null }),
      );
    });
  });

  describe('authorship', () => {
    it('credits the person creating it unless they say otherwise', async () => {
      await service.create(
        { subsectionId: 'sub-1', title: 'Angle closure' },
        makeUser(),
      );

      expect(lectures.save).toHaveBeenCalledWith(
        expect.objectContaining({
          authorId: 'user-author',
          createdById: 'user-author',
        }),
      );
    });

    it('lets an administrator file a lecture under somebody else’s name', async () => {
      await service.create(
        {
          subsectionId: 'sub-1',
          title: 'Angle closure',
          authorId: 'user-sally',
        },
        makeUser({ id: 'admin-1', role: UserRole.PROGRAM_ADMINISTRATOR }),
      );

      expect(lectures.save).toHaveBeenCalledWith(
        expect.objectContaining({
          authorId: 'user-sally',
          createdById: 'admin-1',
        }),
      );
    });

    it('offers the lecture on the author’s behalf, not the filer’s', async () => {
      users.findOne.mockResolvedValue({
        id: 'user-sally',
        institutionId: 'inst-einstein',
      } as User);

      await service.create(
        { subsectionId: 'sub-1', title: 'Angle closure', authorId: 'user-sally' },
        makeUser({ id: 'admin-1', role: UserRole.PROGRAM_ADMINISTRATOR }),
      );

      expect(lectures.save).toHaveBeenCalledWith(
        expect.objectContaining({ institutionId: 'inst-einstein' }),
      );
    });

    it('refuses an author who does not exist', async () => {
      users.findOne.mockResolvedValue(null);

      await expect(
        service.create(
          { subsectionId: 'sub-1', title: 'A', authorId: 'nobody' },
          makeUser(),
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('refuses to make a co-author the author as well', async () => {
      coAuthors.findOne.mockResolvedValue({ id: 'ca-1' });

      await expect(
        service.update('lec-1', { authorId: 'user-sally' }, makeUser()),
      ).rejects.toThrow(/already a co-author/);
    });

    it('keeps the filer able to edit after handing the lecture over', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({ authorId: 'user-sally', createdById: 'admin-1' }),
      );

      await expect(
        service.update(
          'lec-1',
          { title: 'Still mine to fix' },
          makeUser({ id: 'admin-1', role: UserRole.FELLOW }),
        ),
      ).resolves.toBeDefined();
    });
  });

  describe('confirmUpload', () => {
    it('refuses when the object is not in the bucket', async () => {
      assets.findOne.mockResolvedValue(makeAsset({ uploadedAt: null }));
      storage.stat.mockResolvedValue(null);

      await expect(
        service.confirmUpload('lec-1', LectureAssetKind.PRESENTATION, makeUser()),
      ).rejects.toThrow(ConflictException);
    });

    it('takes the size from the bucket, not from the browser', async () => {
      assets.findOne.mockResolvedValue(
        makeAsset({ uploadedAt: null, sizeBytes: '1' }),
      );

      await service.confirmUpload(
        'lec-1',
        LectureAssetKind.PRESENTATION,
        makeUser(),
      );

      expect(assets.save).toHaveBeenCalledWith(
        expect.objectContaining({ sizeBytes: '2048' }),
      );
    });

    it('leaves a PDF alone rather than sending it to be converted', async () => {
      assets.findOne.mockResolvedValue(makeAsset({ uploadedAt: null }));

      await service.confirmUpload(
        'lec-1',
        LectureAssetKind.PRESENTATION,
        makeUser(),
      );

      expect(converter.toPdf).not.toHaveBeenCalled();
      expect(assets.save).toHaveBeenCalledWith(
        expect.objectContaining({
          conversionStatus: AssetConversionStatus.NONE,
        }),
      );
    });

    it('converts a deck and keeps the original beside the PDF', async () => {
      const deck = makeAsset({
        uploadedAt: null,
        contentType: PPTX,
        objectKey: 'lectures/lec-1/presentation/abc.pptx',
        fileName: 'slides.pptx',
      });
      assets.findOne.mockResolvedValue(deck);

      await service.confirmUpload(
        'lec-1',
        LectureAssetKind.PRESENTATION,
        makeUser(),
      );

      expect(converter.toPdf).toHaveBeenCalledWith(
        'test-bucket',
        'lectures/lec-1/presentation/abc.pptx',
        'lectures/lec-1/presentation/abc.pdf',
      );
      expect(deck.derivedObjectKey).toBe('lectures/lec-1/presentation/abc.pdf');
      expect(deck.conversionStatus).toBe(AssetConversionStatus.READY);
      // The deck itself is still there — it is what a co-author picks up.
      expect(deck.objectKey).toBe('lectures/lec-1/presentation/abc.pptx');
    });

    it('records a failed conversion instead of throwing it at the author', async () => {
      converter.toPdf.mockRejectedValue(new Error('LibreOffice produced no PDF'));
      const deck = makeAsset({
        uploadedAt: null,
        contentType: PPTX,
        objectKey: 'lectures/lec-1/presentation/abc.pptx',
      });
      assets.findOne.mockResolvedValue(deck);

      await expect(
        service.confirmUpload('lec-1', LectureAssetKind.PRESENTATION, makeUser()),
      ).resolves.toBeDefined();

      expect(deck.conversionStatus).toBe(AssetConversionStatus.FAILED);
      expect(deck.conversionError).toBe('LibreOffice produced no PDF');
      expect(deck.derivedObjectKey).toBeNull();
    });

    it('clears the PDF the previous file left behind', async () => {
      assets.findOne.mockResolvedValue(
        makeAsset({
          uploadedAt: null,
          derivedObjectKey: 'lectures/lec-1/presentation/old.pdf',
        }),
      );

      await service.confirmUpload(
        'lec-1',
        LectureAssetKind.PRESENTATION,
        makeUser(),
      );

      expect(storage.remove).toHaveBeenCalledWith(
        'lectures/lec-1/presentation/old.pdf',
      );
    });
  });

  describe('retryConversion', () => {
    it('does not make the author upload the deck again', async () => {
      const deck = makeAsset({
        contentType: PPTX,
        objectKey: 'lectures/lec-1/presentation/abc.pptx',
        conversionStatus: AssetConversionStatus.FAILED,
        conversionError: 'It went wrong',
      });
      assets.findOne.mockResolvedValue(deck);

      await service.retryConversion(
        'lec-1',
        LectureAssetKind.PRESENTATION,
        makeUser(),
      );

      expect(converter.toPdf).toHaveBeenCalled();
      expect(deck.conversionStatus).toBe(AssetConversionStatus.READY);
      expect(deck.conversionError).toBeNull();
    });

    it('refuses a file that never needed converting', async () => {
      assets.findOne.mockResolvedValue(makeAsset());

      await expect(
        service.retryConversion('lec-1', LectureAssetKind.PRESENTATION, makeUser()),
      ).rejects.toThrow(ConflictException);
    });
  });

  /**
   * The lecture is the talk, so the video is what publishing requires and the
   * deck is optional. It used to be the other way round. See EYE-26.
   */
  describe('publish', () => {
    const video = (overrides: Partial<LectureAsset> = {}) =>
      makeAsset({
        id: 'asset-video',
        kind: LectureAssetKind.VIDEO,
        objectKey: 'lectures/lec-1/video/abc.mp4',
        fileName: 'talk.mp4',
        contentType: 'video/mp4',
        ...overrides,
      });

    it('refuses without a video', async () => {
      lectures.findOne.mockResolvedValue(makeLecture({ assets: [] }));

      await expect(service.publish('lec-1', makeUser())).rejects.toThrow(
        /video/,
      );
    });

    it('refuses a lecture that is only slides', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({ assets: [makeAsset()] }),
      );

      await expect(service.publish('lec-1', makeUser())).rejects.toThrow(
        ConflictException,
      );
    });

    it('refuses when the video was never confirmed', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({ assets: [video({ uploadedAt: null })] }),
      );

      await expect(service.publish('lec-1', makeUser())).rejects.toThrow(
        ConflictException,
      );
    });

    it('publishes a video on its own, with no slides at all', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({ assets: [video()] }),
      );

      await service.publish('lec-1', makeUser());

      expect(lectures.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: LectureStatus.PUBLISHED }),
      );
    });

    it('refuses while a deck that is there is still being converted', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({
          assets: [
            video(),
            makeAsset({ conversionStatus: AssetConversionStatus.PENDING }),
          ],
        }),
      );

      await expect(service.publish('lec-1', makeUser())).rejects.toThrow(
        /still being turned into a PDF/,
      );
    });

    it('refuses when a deck that is there could not be converted', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({
          assets: [
            video(),
            makeAsset({ conversionStatus: AssetConversionStatus.FAILED }),
          ],
        }),
      );

      await expect(service.publish('lec-1', makeUser())).rejects.toThrow(
        /Fix it or remove it/,
      );
    });
  });

  describe('permissions', () => {
    it('refuses an edit by somebody else’s account', async () => {
      await expect(
        service.update('lec-1', { title: 'Hijacked' }, makeUser({ id: 'other' })),
      ).rejects.toThrow(ForbiddenException);
    });

    it('lets a program administrator at the same institution edit', async () => {
      await expect(
        service.update(
          'lec-1',
          { title: 'Edited' },
          makeUser({
            id: 'other',
            role: UserRole.PROGRAM_ADMINISTRATOR,
            institutionId: MONTEFIORE,
          }),
        ),
      ).resolves.toBeDefined();
    });

    it('refuses a program administrator from another institution', async () => {
      await expect(
        service.update(
          'lec-1',
          { title: 'Edited' },
          makeUser({
            id: 'other',
            role: UserRole.PROGRAM_ADMINISTRATOR,
            institutionId: STANFORD,
          }),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('hides a draft from everyone but its author, as a 404', async () => {
      await expect(
        service.findOneFor('lec-1', makeUser({ id: 'stranger', role: UserRole.RESIDENT })),
      ).rejects.toThrow(NotFoundException);
    });

    it('hides an institution-only lecture from other institutions', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({
          status: LectureStatus.PUBLISHED,
          visibility: LectureVisibility.OWN_INSTITUTION,
        }),
      );

      await expect(
        service.findOneFor(
          'lec-1',
          makeUser({ id: 'stranger', role: UserRole.RESIDENT, institutionId: STANFORD }),
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeAsset', () => {
    // The video, not the deck: a published lecture without its video is a
    // lecture nobody can watch, while one without slides is just a lecture
    // with no handout. See EYE-26.
    it('refuses to strip a published lecture of its video', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({
          status: LectureStatus.PUBLISHED,
          assets: [makeAsset({ kind: LectureAssetKind.VIDEO })],
        }),
      );

      await expect(
        service.removeAsset('lec-1', LectureAssetKind.VIDEO, makeUser()),
      ).rejects.toThrow(ConflictException);
    });

    it('lets the slides go from a published lecture', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({ status: LectureStatus.PUBLISHED, assets: [makeAsset()] }),
      );
      assets.findOne.mockResolvedValue(makeAsset({ objectKey: 'k' }));

      await expect(
        service.removeAsset('lec-1', LectureAssetKind.PRESENTATION, makeUser()),
      ).resolves.toBeDefined();
    });

    it('deletes the object before the row', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({ assets: [makeAsset({ kind: LectureAssetKind.VIDEO })] }),
      );
      assets.findOne.mockResolvedValue(
        makeAsset({ kind: LectureAssetKind.VIDEO, objectKey: 'k' }),
      );

      await service.removeAsset('lec-1', LectureAssetKind.VIDEO, makeUser());

      expect(storage.remove).toHaveBeenCalledWith('k');
      expect(assets.delete).toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('clears the files out of the bucket before dropping the lecture', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({
          assets: [
            makeAsset({ objectKey: 'a' }),
            makeAsset({ kind: LectureAssetKind.VIDEO, objectKey: 'b' }),
          ],
        }),
      );

      await service.remove('lec-1', makeUser());

      expect(storage.remove).toHaveBeenCalledWith('a');
      expect(storage.remove).toHaveBeenCalledWith('b');
      expect(lectures.delete).toHaveBeenCalledWith({ id: 'lec-1' });
    });
  });

  /**
   * The slides come through the API rather than straight from the bucket, so
   * that a browser which cannot reach Cloud Storage can still read a lecture.
   * See EYE-24.
   */
  describe('fileContent', () => {
    it('hands back the PDF the viewer should read', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({ assets: [makeAsset()] }),
      );

      const file = await service.fileContent(
        'lec-1',
        LectureAssetKind.PRESENTATION,
        makeUser(),
      );

      expect(storage.readStream).toHaveBeenCalledWith(
        'lectures/lec-1/presentation/abc.pdf',
      );
      expect(file.contentType).toBe('application/pdf');
      expect(file.filename).toBe('slides.pdf');
      expect(file.size).toBe(2048);
    });

    it('serves the converted copy of a deck, named as a PDF', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({
          assets: [
            makeAsset({
              fileName: 'slides.pptx',
              contentType: PPTX,
              derivedObjectKey: 'lectures/lec-1/presentation/abc.pdf',
              conversionStatus: AssetConversionStatus.READY,
            }),
          ],
        }),
      );

      const file = await service.fileContent(
        'lec-1',
        LectureAssetKind.PRESENTATION,
        makeUser(),
      );

      expect(storage.readStream).toHaveBeenCalledWith(
        'lectures/lec-1/presentation/abc.pdf',
      );
      expect(file.filename).toBe('slides.pdf');
    });

    it('refuses a deck that has not been converted yet', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({
          assets: [
            makeAsset({
              fileName: 'slides.pptx',
              contentType: PPTX,
              derivedObjectKey: null,
              conversionStatus: AssetConversionStatus.PENDING,
            }),
          ],
        }),
      );

      await expect(
        service.fileContent(
          'lec-1',
          LectureAssetKind.PRESENTATION,
          makeUser(),
        ),
      ).rejects.toThrow(ConflictException);
      expect(storage.readStream).not.toHaveBeenCalled();
    });

    // A 404 rather than a 403, same as everywhere else: a draft should not be
    // discoverable by poking at ids.
    it('does not open the store for a lecture this reader may not see', async () => {
      lectures.findOne.mockResolvedValue(
        makeLecture({
          status: LectureStatus.DRAFT,
          assets: [makeAsset()],
        }),
      );

      await expect(
        service.fileContent(
          'lec-1',
          LectureAssetKind.PRESENTATION,
          makeUser({ id: 'someone-else', role: UserRole.RESIDENT }),
        ),
      ).rejects.toThrow(NotFoundException);
      expect(storage.readStream).not.toHaveBeenCalled();
    });
  });
});
