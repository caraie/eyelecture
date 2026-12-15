import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Lecture } from './lecture.entity';
import { User } from '../../users/entities/user.entity';

/**
 * What one learner wrote down while watching one lecture.
 *
 * One row per learner per lecture, rewritten in place: a notepad is a single
 * sheet you keep adding to, not a stack of entries, and nobody wants to manage
 * a list of their own notes about one lecture.
 *
 * Private, and deliberately so. No endpoint reads anybody else's — not an
 * administrator's, not the lecture author's. A resident writing "still don't
 * understand this" should be able to do it without an audience.
 */
@Entity('lecture_notes')
@Index('IDX_lecture_notes_user_lecture', ['userId', 'lectureId'], {
  unique: true,
})
export class LectureNote {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'uuid' })
  lectureId!: string;

  @ManyToOne(() => Lecture, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lectureId' })
  lecture!: Lecture;

  /** Plain text, newlines and all. Empty is a sheet they cleared. */
  @Column({ type: 'text', default: '' })
  body!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
