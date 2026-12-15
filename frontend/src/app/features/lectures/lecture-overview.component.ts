import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { LecturesService } from '../../core/services/lectures.service';
import { QuizAttemptsService } from '../../core/services/quiz-attempts.service';
import { LectureNotesService } from '../../core/services/lecture-notes.service';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import {
  Lecture,
  LectureAssetKind,
  QUIZ_PHASE_LABELS,
  QuizAttemptSummary,
} from '../../core/models/lecture.model';

/**
 * The front door of a lecture.
 *
 * Everything that says what this lecture *is* lives here — the title, who
 * wrote it, what is in it, and the objectives — and then there is one button.
 * The reader decides to begin before anything begins: no video loads, no
 * progress is recorded, nothing is marked as started. Opening a lecture to see
 * what it covers is not reading it. See EYE-47.
 *
 * The objectives moved here from the panel beside the player. They are what a
 * reader checks before they commit and after they are done, not something to
 * read out of the corner of an eye while a video plays.
 */
@Component({
  selector: 'el-lecture-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    RouterLink,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './lecture-overview.component.html',
  styleUrl: './lecture-overview.component.scss',
})
export class LectureOverviewComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly api = inject(LecturesService);
  private readonly attempts = inject(QuizAttemptsService);
  private readonly notes = inject(LectureNotesService);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotificationService);

  readonly loading = signal(true);
  readonly lecture = signal<Lecture | null>(null);
  readonly startedAt = signal<string | null>(null);
  readonly completedAt = signal<string | null>(null);

  /**
   * Whether they have written anything on this lecture before.
   *
   * The link is only offered when there is something behind it: an empty
   * notepad is reached from inside the lecture, where the writing happens.
   * See EYE-64.
   */
  readonly hasNotes = signal(false);

  /** Every submitted sitting on this lecture, newest first. See EYE-55. */
  readonly attemptHistory = signal<QuizAttemptSummary[]>([]);
  readonly phaseLabels = QUIZ_PHASE_LABELS;

  readonly lastAttempt = computed(() => this.attemptHistory()[0] ?? null);
  readonly earlierAttempts = computed(() => this.attemptHistory().slice(1));

  percent(attempt: QuizAttemptSummary): number {
    return attempt.total ? Math.round((attempt.score / attempt.total) * 100) : 0;
  }

  private has(kind: LectureAssetKind): boolean {
    return (this.lecture()?.assets ?? []).some((asset) => asset.kind === kind);
  }

  readonly hasVideo = computed(() => this.has('video'));
  readonly hasSlides = computed(() => this.has('presentation'));
  readonly hasTranscript = computed(() => this.has('transcript'));
  readonly hasQuiz = computed(() => (this.lecture()?.questionCount ?? 0) > 0);

  readonly started = computed(() => this.startedAt() !== null);
  readonly completed = computed(() => this.completedAt() !== null);

  /**
   * Whether Start lecture opens the pretest.
   *
   * Every time, not only the first: a resident coming back to a lecture months
   * later may well want to see what they still remember before watching it
   * again, and that is exactly what a pretest is for. The flow says which test
   * it is when it starts the attempt, so finishing the lecture once no longer
   * turns every later sitting into a post-test. See EYE-56.
   */
  readonly offersPreQuiz = computed(
    () => this.hasQuiz() && this.lecture()?.quizAvailability !== 'post',
  );

  readonly offersPostQuiz = computed(
    () => this.hasQuiz() && this.lecture()?.quizAvailability !== 'pre',
  );

  /**
   * One door, named the same whether it is the first time through or the
   * fifth. Review said something slightly different about a lecture somebody
   * is about to watch again from the start. See EYE-52.
   */
  readonly callToAction = computed(() =>
    this.started() && !this.completed() ? 'Continue the lecture' : 'Start lecture',
  );

  readonly credited = computed(() =>
    (this.lecture()?.coAuthors ?? []).filter((person) => !person.invited),
  );

  /** Generous on purpose; the editor screen is what actually decides. */
  readonly canEdit = computed(() => {
    const lecture = this.lecture();
    if (!lecture || !this.auth.canWriteLectures()) return false;
    return (
      lecture.status === 'draft' ||
      this.auth.isSuperUser() ||
      this.auth.isProgramAdministrator() ||
      lecture.authorId === this.auth.user()?.id
    );
  });

  constructor() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) this.load(id);
  }

  private load(id: string): void {
    this.api.get(id).subscribe({
      next: (lecture) => {
        this.lecture.set(lecture);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.showHttpError(error, 'Could not open that lecture');
      },
    });

    // Read, never written: this page is not the lecture. Quiet on failure —
    // the worst a missing answer does is offer Start where it meant Continue.
    this.attempts.progress(id).subscribe({
      next: (progress) => {
        this.startedAt.set(progress.startedAt);
        this.completedAt.set(progress.completedAt);
      },
      error: () => undefined,
    });

    // Also quiet: a history that will not load is a missing paragraph, not a
    // reason to put an error over a lecture somebody wanted to read.
    this.attempts.history({ lectureId: id }).subscribe({
      next: (attempts) => this.attemptHistory.set(attempts),
      error: () => undefined,
    });

    this.notes.read(id).subscribe({
      next: (note) => this.hasNotes.set(note.body.trim().length > 0),
      error: () => undefined,
    });
  }

  /**
   * In through the pre-lecture quiz when there is one to sit, and straight to
   * the material when there is not. The quiz step can be skipped from there;
   * it is a question asked, not a gate.
   */
  begin(): void {
    const lecture = this.lecture();
    if (!lecture) return;

    if (this.offersPreQuiz()) {
      void this.router.navigate(['/app/lectures', lecture.id, 'quiz'], {
        queryParams: { flow: 'pre' },
      });
      return;
    }
    void this.router.navigate(['/app/lectures', lecture.id, 'learn']);
  }

  /**
   * The deck, without walking the lecture to reach it.
   *
   * Fetched with the session and handed to the browser as a blob: the file
   * comes from our own API, so a plain link would not carry the token. See
   * EYE-24.
   */
  downloadSlides(): void {
    const lecture = this.lecture();
    if (!lecture) return;

    this.http
      .get(this.api.fileDownloadUrl(lecture.id, 'presentation'), {
        responseType: 'blob',
        observe: 'response',
      })
      .subscribe({
        next: (response) => {
          const blob = response.body;
          if (!blob) return;

          const disposition = response.headers.get('Content-Disposition') ?? '';
          const named = /filename="?([^"]+)"?/.exec(disposition);
          const href = URL.createObjectURL(blob);

          const link = document.createElement('a');
          link.href = href;
          link.download = named?.[1] ?? 'lecture';
          link.click();
          URL.revokeObjectURL(href);
        },
        error: (error: unknown) =>
          this.notify.showHttpError(error, 'Could not download the slides'),
      });
  }
}
