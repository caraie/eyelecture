import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LectureNote } from './entities/lecture-note.entity';
import { LecturesService } from './lectures.service';
import { User } from '../users/entities/user.entity';

/**
 * A learner's own notes on a lecture.
 *
 * Every call here is scoped to the signed-in learner, by construction: the
 * learner's id is part of the lookup rather than something checked afterwards,
 * so there is no path that reads somebody else's sheet.
 */
@Injectable()
export class LectureNotesService {
  constructor(
    @InjectRepository(LectureNote)
    private readonly notes: Repository<LectureNote>,
    private readonly lectures: LecturesService,
  ) {}

  /** Null when they have never written anything on this lecture. */
  async read(lectureId: string, learner: User): Promise<LectureNote | null> {
    // Also what refuses a draft or another institution's lecture, as a 404.
    await this.lectures.findOneFor(lectureId, learner);

    return this.notes.findOne({ where: { lectureId, userId: learner.id } });
  }

  /**
   * Writing the sheet.
   *
   * The whole body every time, because that is what a textarea has. Saving an
   * empty sheet keeps the row: it records that they cleared it, and the next
   * save has somewhere to go.
   */
  async write(
    lectureId: string,
    body: string,
    learner: User,
  ): Promise<LectureNote> {
    await this.lectures.findOneFor(lectureId, learner);

    const existing = await this.notes.findOne({
      where: { lectureId, userId: learner.id },
    });
    if (existing) {
      existing.body = body;
      return this.notes.save(existing);
    }

    return this.notes.save(
      this.notes.create({ lectureId, userId: learner.id, body }),
    );
  }
}
