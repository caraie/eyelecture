import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Lecture } from './lecture.entity';

/** Which part of the lecture a passage came out of. */
export type PassageSource = 'title' | 'objectives' | 'slides' | 'transcript';

/**
 * One searchable passage of a lecture, with what it means.
 *
 * A lecture is an hour long; averaging all of it into one vector would lose
 * the very thing somebody is searching for. So it is broken into passages, and
 * the passage that matches is also what can be shown back as the reason it
 * matched.
 *
 * The vector column is declared without a type here on purpose. TypeORM has no
 * idea what `vector(1536)` is, and a column it cannot describe is one it would
 * try to alter on every `migration:generate`; the migration owns it. Reads and
 * writes go through raw SQL for the same reason — see SearchService.
 */
@Entity('lecture_passages')
@Index('IDX_lecture_passages_lecture', ['lectureId'])
export class LecturePassage {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  lectureId!: string;

  @ManyToOne(() => Lecture, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lectureId' })
  lecture!: Lecture;

  @Column({ type: 'varchar', length: 20 })
  source!: PassageSource;

  @Column({ type: 'int', default: 0 })
  sortOrder!: number;

  @Column({ type: 'text' })
  text!: string;

  /**
   * Which model produced the vector. Two models' embeddings cannot be compared
   * with each other, and mixing them would give wrong answers rather than
   * errors — the kind of bug that is found months later by somebody wondering
   * why search got worse.
   */
  @Column({ type: 'varchar', length: 60 })
  model!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
