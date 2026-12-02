import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { LectureCoAuthor } from './lecture-co-author.entity';
import { Subsection } from '../../lecture-bank/entities/subsection.entity';
import { User } from '../../users/entities/user.entity';
import { Institution } from '../../institutions/entities/institution.entity';
import { LectureAsset } from './lecture-asset.entity';
import { LectureStatus } from '../enums/lecture-status.enum';
import { LectureVisibility } from '../enums/lecture-visibility.enum';
import { QuizAvailability } from '../enums/quiz-availability.enum';
import { QuizQuestion } from './quiz-question.entity';

/**
 * A lecture: a presentation to read through, and optionally a video to watch.
 *
 * It belongs to exactly one subsection, which is what makes the Lecture Bank a
 * catalogue rather than a pile. The files themselves are rows in
 * `lecture_assets`; this table is the thing people search, filter and credit.
 */
@Entity('lectures')
@Index('IDX_lectures_subsection', ['subsectionId'])
@Index('IDX_lectures_status', ['status'])
export class Lecture {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  subsectionId!: string;

  @ManyToOne(() => Subsection, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'subsectionId' })
  subsection!: Subsection;

  @Column({ length: 300 })
  title!: string;

  /**
   * What a learner should be able to do afterwards, one line each.
   *
   * A real array rather than one blob of text: objectives are a list in every
   * lecture anybody writes, and when the column was free text each author
   * invented their own dashes and the page showed whatever they typed. A
   * `text[]` also survives an objective that contains a comma, which is why it
   * is not the `simple-array` the keywords column uses. See EYE-27.
   */
  @Column({ type: 'text', array: true, default: () => "'{}'" })
  objectives!: string[];

  /**
   * Free tags, no longer asked for or shown.
   *
   * Keywords were a tax on the author paid in the hope that somebody later
   * searched for exactly the word they guessed; search over the real content
   * replaces them. The column stays so nothing already typed is thrown away.
   * See EYE-28.
   */
  @Column({ type: 'simple-array', default: '' })
  keywords!: string[];

  /**
   * The name to credit, as it appears on the title slide.
   *
   * An administrator uploading a colleague's talk is a filing clerk, not the
   * author, and `authorId` cannot say so: most of the people credited on these
   * lectures have no account here and may never have one. So the credit is
   * text, and `authorId` goes on meaning "whose lecture is this, for
   * permissions", which is a different question. See EYE-29.
   */
  @Column({ type: 'varchar', length: 200, nullable: true })
  authorName!: string | null;

  /**
   * Who wrote it — the name on the lecture. Nullable and ON DELETE SET NULL,
   * matching how the rest of the app treats attribution: deleting an account
   * must not delete the lecture, it just loses the name attached to it.
   *
   * Not necessarily whoever filed it: an administrator often puts a
   * colleague's deck in the bank, and crediting themselves for it would be
   * wrong. `createdById` is the other half of that.
   */
  @Column({ type: 'uuid', nullable: true })
  authorId!: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'authorId' })
  author!: User | null;

  /**
   * Who filed it. Set once and never changed, so "who put this here?" still
   * has an answer after the author has been handed over to somebody else.
   *
   * It also keeps the right to edit with the person who did the filing: an
   * administrator who names a colleague as the author does not thereby lock
   * themselves out of the lecture they just uploaded.
   */
  @Column({ type: 'uuid', nullable: true })
  createdById!: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'createdById' })
  createdBy!: User | null;

  /**
   * The institution the lecture is offered on behalf of, captured when it is
   * created rather than read from the author later — an author who moves
   * institutions does not take their published lectures with them.
   */
  @Column({ type: 'uuid', nullable: true })
  institutionId!: string | null;

  @ManyToOne(() => Institution, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'institutionId' })
  institution!: Institution | null;

  @Column({
    type: 'enum',
    enum: LectureVisibility,
    default: LectureVisibility.ALL_INSTITUTIONS,
  })
  visibility!: LectureVisibility;

  /** Only published lectures appear in the bank for learners. */
  @Column({ type: 'enum', enum: LectureStatus, default: LectureStatus.DRAFT })
  status!: LectureStatus;

  @Column({ type: 'timestamptz', nullable: true })
  publishedAt!: Date | null;

  @OneToMany(() => LectureAsset, (asset) => asset.lecture)
  assets!: LectureAsset[];

  @OneToMany(() => QuizQuestion, (question) => question.lecture)
  questions!: QuizQuestion[];

  /**
   * When the quiz may be taken. Meaningless until there are questions — a
   * lecture with none simply has no quiz.
   */
  @Column({
    type: 'enum',
    enum: QuizAvailability,
    default: QuizAvailability.BOTH,
  })
  quizAvailability!: QuizAvailability;

  /**
   * Not a column. Filled in by the service so a card can say "5 questions"
   * without every screen loading every option of every question.
   */
  questionCount?: number;

  /**
   * Not a column either. Who else is credited, filled in by the service.
   *
   * Credit only, for now: a co-author's name goes on the lecture, but editing
   * it is still the author's and the administrators'. The story leaves that
   * open, and the narrower rule is the one that can be widened later without
   * anybody having quietly rewritten somebody else's lecture in between.
   */
  coAuthors?: LectureCoAuthor[];

  /**
   * Not a column either. A short-lived link to the tile image, minted with
   * the list so a page of cards is one request rather than one per card.
   * Null when the lecture has no tile.
   */
  tileUrl?: string | null;

  /**
   * When the search index was last rebuilt for this lecture. Null means it is
   * not in the index — a draft, or a lecture indexed before there was a key to
   * embed with. See EYE-32.
   */
  @Column({ type: 'timestamptz', nullable: true })
  indexedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
