import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { LowerCasePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { QuestionReviewComponent } from '../../shared/components/question-review.component';
import { QuizAttemptsService } from '../../core/services/quiz-attempts.service';
import { LecturesService } from '../../core/services/lectures.service';
import { NotificationService } from '../../core/services/notification.service';
import {
  QUIZ_PHASE_LABELS,
  QuizAttempt,
  QuizPhase,
} from '../../core/models/lecture.model';

/**
 * Sitting a lecture's quiz: one question at a time, answers saved as they go.
 *
 * Leaving before submitting costs nothing — the attempt stays open and
 * unscored, and coming back offers to resume it or throw it away. Until it is
 * submitted it is not in the history at all.
 */
@Component({
  selector: 'el-take-quiz',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LowerCasePipe,
    RouterLink,
    MatIconModule,
    MatButtonModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    QuestionReviewComponent,
  ],
  templateUrl: './take-quiz.component.html',
  styleUrl: './take-quiz.component.scss',
})
export class TakeQuizComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(QuizAttemptsService);
  private readonly lectures = inject(LecturesService);
  private readonly notify = inject(NotificationService);

  readonly phaseLabels = QUIZ_PHASE_LABELS;

  readonly lectureId = this.route.snapshot.paramMap.get('id') ?? '';

  /**
   * Set when the quiz is a step of the lecture rather than a page somebody
   * navigated to on purpose: 'pre' on the way in, 'post' on the way out.
   *
   * It changes two things and no more — a Skip appears, and finishing carries
   * on to wherever the reader was going instead of dropping them here. The
   * attempt itself is identical either way, and the server still decides which
   * phase it counts as; this flag is about the door, not the marking. See
   * EYE-49.
   */
  readonly flow = this.route.snapshot.queryParamMap.get('flow');
  readonly inFlow = this.flow === 'pre' || this.flow === 'post';

  /**
   * Skipping is for the pretest.
   *
   * The pretest is a question asked — what do you know before we start — and
   * nobody has to answer it. The post-test is what the lecture is measured by,
   * so for now it is required. See EYE-57.
   */
  readonly canSkip = this.flow === 'pre';

  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly attempt = signal<QuizAttempt | null>(null);
  readonly index = signal(0);
  readonly lectureHasSlides = signal(false);

  /** Set when they press Submit with questions still blank. */
  readonly confirmingBlanks = signal(false);

  readonly done = computed(() => this.attempt()?.submittedAt !== null);
  readonly questions = computed(() => this.attempt()?.questions ?? []);
  readonly current = computed(() => this.questions()[this.index()] ?? null);
  readonly answered = computed(
    () => this.questions().filter((q) => q.chosenIndex !== null).length,
  );
  readonly blanks = computed(() => this.questions().length - this.answered());
  readonly progress = computed(() => {
    const total = this.questions().length;
    return total ? Math.round((this.answered() / total) * 100) : 0;
  });
  readonly isLast = computed(
    () => this.index() === this.questions().length - 1,
  );

  /**
   * Nothing moves until this question is answered.
   *
   * Blanks were allowed through and marked wrong at the end, which meant the
   * commonest way to lose a mark was inattention rather than not knowing. See
   * EYE-59.
   */
  readonly currentAnswered = computed(
    () => this.current()?.chosenIndex !== null,
  );

  /**
   * How far forward the dots may jump: everything answered, plus the first
   * question that is not. Going back over answered questions is free.
   */
  private readonly reachable = computed(() => {
    const questions = this.questions();
    const blank = questions.findIndex((q) => q.chosenIndex === null);
    return blank === -1 ? questions.length - 1 : blank;
  });

  canGoTo(index: number): boolean {
    return index <= this.reachable();
  }

  /** What the server should be told this sitting is, when the flow knows. */
  private wantedPhase(): QuizPhase | undefined {
    return this.flow === 'pre' || this.flow === 'post' ? this.flow : undefined;
  }
  readonly percent = computed(() => {
    const attempt = this.attempt();
    if (!attempt?.total) return 0;
    return Math.round((attempt.score / attempt.total) * 100);
  });

  /**
   * Straight into a fresh sitting.
   *
   * There is no offer to resume. A test abandoned half-way and picked up hours
   * later measures nothing, so leaving means starting again — the server
   * throws away whatever was open as this one begins. See EYE-60.
   */
  constructor() {
    this.begin();

    // Only so the results page knows whether there are slides to send them
    // back to. Quiet on failure: one missing link, not an error over a score.
    this.lectures.get(this.lectureId).subscribe({
      next: (lecture) =>
        this.lectureHasSlides.set(
          lecture.assets.some((asset) => asset.kind === 'presentation'),
        ),
      error: () => undefined,
    });
  }

  private begin(): void {
    this.busy.set(true);
    this.api.start(this.lectureId, this.wantedPhase()).subscribe({
      next: (attempt) => {
        this.loading.set(false);
        this.busy.set(false);
        this.attempt.set(attempt);
        this.index.set(0);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.busy.set(false);
        this.notify.showHttpError(error, 'Could not start that quiz');
        // Mid-flow, a quiz that will not start is not a reason to stop the
        // reader: carry on to where they were going.
        if (this.inFlow) this.onward();
        else void this.router.navigate(['/app/lectures', this.lectureId]);
      },
    });
  }

  /** Where the flow goes next: into the lecture, or back out to its front. */
  onward(): void {
    void this.router.navigate(
      this.flow === 'pre'
        ? ['/app/lectures', this.lectureId, 'learn']
        : ['/app/lectures', this.lectureId],
    );
  }

  /**
   * Not for me, thanks — the pretest only.
   *
   * The attempt opened on the way in is thrown away rather than left sitting,
   * so nothing of a test that was declined ends up in the record.
   */
  skip(): void {
    const attempt = this.attempt();
    if (!attempt || attempt.submittedAt) {
      this.onward();
      return;
    }

    this.api.discard(attempt.id).subscribe({
      next: () => this.onward(),
      // Still move on. Leaving them on a quiz they said no to, because the
      // tidying up failed, would be the worse answer.
      error: () => this.onward(),
    });
  }

  /** One key per question and position, so no input is ever reused. */
  optionKey(position: number): string {
    return `${this.current()?.sortOrder ?? 0}:${position}`;
  }

  choose(chosenIndex: number): void {
    const attempt = this.attempt();
    const question = this.current();
    if (!attempt || !question || this.done()) return;

    this.api.answer(attempt.id, question.sortOrder, chosenIndex).subscribe({
      next: (updated) => this.attempt.set(updated),
      error: (error: unknown) =>
        this.notify.showHttpError(error, 'Could not record that answer'),
    });
  }

  go(by: -1 | 1): void {
    const to = this.index() + by;
    if (to < 0 || to >= this.questions().length) return;
    this.index.set(to);
  }

  goTo(index: number): void {
    if (!this.canGoTo(index)) return;
    this.index.set(index);
    this.confirmingBlanks.set(false);
  }

  /** Submitting with blanks asks once; pressing again goes through. */
  trySubmit(): void {
    if (this.blanks() > 0 && !this.confirmingBlanks()) {
      this.confirmingBlanks.set(true);
      return;
    }
    this.submit();
  }

  private submit(): void {
    const attempt = this.attempt();
    if (!attempt || this.busy()) return;

    this.busy.set(true);
    this.confirmingBlanks.set(false);
    this.api.submit(attempt.id).subscribe({
      next: (marked) => {
        this.busy.set(false);
        this.attempt.set(marked);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.notify.showHttpError(error, 'Could not submit that quiz');
      },
    });
  }
}
