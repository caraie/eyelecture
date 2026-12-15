import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { LectureNote } from '../entities/lecture-note.entity';

/**
 * 20,000 characters is about eight pages of typing, which is far more than
 * anybody writes while watching a lecture and far less than a paste of the
 * whole transcript. The limit is here so a runaway client cannot fill the
 * column, not to tell a learner how much to write.
 */
export class SaveLectureNoteDto {
  @ApiProperty({ maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  body!: string;
}

export class LectureNoteDto {
  @ApiProperty() body!: string;
  @ApiProperty({ nullable: true, description: 'Null when nothing is saved yet' })
  updatedAt!: Date | null;

  static from(note: LectureNote | null): LectureNoteDto {
    return {
      body: note?.body ?? '',
      updatedAt: note?.updatedAt ?? null,
    };
  }
}
