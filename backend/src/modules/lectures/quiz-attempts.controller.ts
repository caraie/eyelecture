import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { QuizAttemptsService } from './quiz-attempts.service';
import { LectureProgressService } from './lecture-progress.service';
import { LectureNotesService } from './lecture-notes.service';
import {
  LectureNoteDto,
  SaveLectureNoteDto,
} from './dto/lecture-note.dto';
import {
  AnswerQuestionDto,
  HistoryQueryDto,
  QuizAttemptDto,
  QuizAttemptSummaryDto,
  StartAttemptDto,
} from './dto/quiz-attempt.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

/**
 * Taking a quiz, and looking back at the ones you have taken.
 *
 * Every route here is about the signed-in learner's own attempts — there is no
 * route that reads somebody else's, by design. Reporting across a programme's
 * learners is a separate story with its own aggregated view.
 */
@ApiTags('quizzes')
@ApiBearerAuth()
@Controller()
export class QuizAttemptsController {
  constructor(
    private readonly attempts: QuizAttemptsService,
    private readonly progress: LectureProgressService,
    private readonly notes: LectureNotesService,
  ) {}

  @Post('lectures/:lectureId/quiz/attempts')
  @ApiOperation({ summary: 'Start a sitting; say which test, or let us infer' })
  async start(
    @Param('lectureId', ParseUUIDPipe) lectureId: string,
    @Body() dto: StartAttemptDto,
    @CurrentUser() user: User,
  ): Promise<QuizAttemptDto> {
    return QuizAttemptDto.from(
      await this.attempts.start(lectureId, user, dto.phase),
    );
  }

  @Get('lectures/:lectureId/quiz/attempts/open')
  @ApiOperation({ summary: 'The sitting you walked away from, if any' })
  async open(
    @Param('lectureId', ParseUUIDPipe) lectureId: string,
    @CurrentUser() user: User,
  ): Promise<QuizAttemptDto | null> {
    const attempt = await this.attempts.resumable(lectureId, user);
    return attempt ? QuizAttemptDto.from(attempt) : null;
  }

  /*
   * The learner's own notes on a lecture.
   *
   * They sit on this controller rather than on the lectures one for the same
   * reason progress and attempts do: everything here is about the signed-in
   * learner's own record, and the lectures controller is about the lecture.
   * See EYE-64.
   */
  @Get('lectures/:lectureId/notes')
  @ApiOperation({ summary: 'Your own notes on this lecture' })
  async readNotes(
    @Param('lectureId', ParseUUIDPipe) lectureId: string,
    @CurrentUser() user: User,
  ): Promise<LectureNoteDto> {
    return LectureNoteDto.from(await this.notes.read(lectureId, user));
  }

  @Put('lectures/:lectureId/notes')
  @ApiOperation({ summary: 'Save the sheet' })
  async writeNotes(
    @Param('lectureId', ParseUUIDPipe) lectureId: string,
    @Body() dto: SaveLectureNoteDto,
    @CurrentUser() user: User,
  ): Promise<LectureNoteDto> {
    return LectureNoteDto.from(
      await this.notes.write(lectureId, dto.body, user),
    );
  }

  @Get('lectures/:lectureId/progress')
  @ApiOperation({ summary: 'How far you have got, without recording anything' })
  async progressFor(
    @Param('lectureId', ParseUUIDPipe) lectureId: string,
    @CurrentUser() user: User,
  ): Promise<{ startedAt: Date | null; completedAt: Date | null }> {
    const row = await this.progress.read(lectureId, user);
    return {
      startedAt: row?.startedAt ?? null,
      completedAt: row?.completedAt ?? null,
    };
  }

  @Post('lectures/:lectureId/progress/started')
  @ApiOperation({ summary: 'Opened the lecture' })
  async started(
    @Param('lectureId', ParseUUIDPipe) lectureId: string,
    @CurrentUser() user: User,
  ): Promise<{ startedAt: Date; completedAt: Date | null }> {
    const row = await this.progress.start(lectureId, user);
    return { startedAt: row.startedAt, completedAt: row.completedAt };
  }

  @Post('lectures/:lectureId/progress/completed')
  @ApiOperation({ summary: 'Finished the lecture' })
  async completed(
    @Param('lectureId', ParseUUIDPipe) lectureId: string,
    @CurrentUser() user: User,
  ): Promise<{ startedAt: Date; completedAt: Date | null }> {
    const row = await this.progress.complete(lectureId, user);
    return { startedAt: row.startedAt, completedAt: row.completedAt };
  }

  @Get('me/quiz-attempts')
  @ApiOperation({ summary: 'Your own history, newest first' })
  async history(
    @Query() query: HistoryQueryDto,
    @CurrentUser() user: User,
  ): Promise<QuizAttemptSummaryDto[]> {
    const attempts = await this.attempts.history(user, query);
    return attempts.map(QuizAttemptSummaryDto.from);
  }

  @Get('quiz-attempts/:id')
  async review(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<QuizAttemptDto> {
    return QuizAttemptDto.from(await this.attempts.review(id, user));
  }

  @Patch('quiz-attempts/:id/answer')
  async answer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnswerQuestionDto,
    @CurrentUser() user: User,
  ): Promise<QuizAttemptDto> {
    const attempt = await this.attempts.answer(
      id,
      { sortOrder: dto.sortOrder, chosenIndex: dto.chosenIndex ?? null },
      user,
    );
    return QuizAttemptDto.from(attempt);
  }

  @Post('quiz-attempts/:id/submit')
  @ApiOperation({ summary: 'Mark it; the score comes back with the answers' })
  async submit(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<QuizAttemptDto> {
    return QuizAttemptDto.from(await this.attempts.submit(id, user));
  }

  @Delete('quiz-attempts/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Throw away a sitting you never submitted' })
  async discard(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.attempts.discard(id, user);
  }
}
