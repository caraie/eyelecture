import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { LecturesService } from '../../core/services/lectures.service';
import { QuizAttemptsService } from '../../core/services/quiz-attempts.service';
import { AuthService } from '../../core/services/auth.service';
import { ViewModeService } from '../../core/services/view-mode.service';
import { NotificationService } from '../../core/services/notification.service';
import { Lecture, LectureAssetKind } from '../../core/models/lecture.model';

/** What the stage is showing. */
type LectureView = 'video' | 'slides' | 'transcript';
import { SlideViewerComponent } from './slide-viewer.component';
import { TranscriptPanelComponent } from './transcript-panel.component';
import { NotesPanelComponent } from './notes-panel.component';
import { Cue, parseTranscript } from './transcript';

/**
 * The lecture itself: the material, and nothing else.
 *
 * This is the middle of the journey, not the whole of it. What the lecture is
 * about, who wrote it and what it should teach you are on the overview the
 * reader came through; here the stage takes the whole width and the only
 * decisions are which part to look at and when to be done. See EYE-48.
 *
 * The video, the slides and the transcript share one stage and a switcher says
 * which is on it — tabs belong over panes of a page, not over three views of
 * one thing, and a strip with a single tab in it is not a strip at all. See
 * EYE-45.
 *
 * The slides and the transcript come from our own API; only the video is a
 * signed link straight to storage, because hundreds of megabytes seeked back
 * and forth is what object storage is for and what our server is not. That
 * link is minted when the video is wanted, not on page load.
 */
@Component({
  selector: 'el-lecture-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatProgressSpinnerModule,
    SlideViewerComponent,
    TranscriptPanelComponent,
    NotesPanelComponent,
  ],
  templateUrl: './lecture-detail.component.html',
  styleUrl: './lecture-detail.component.scss',
})
export class LectureDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly api = inject(LecturesService);
  private readonly attempts = inject(QuizAttemptsService);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotificationService);
  readonly viewMode = inject(ViewModeService);

  readonly loading = signal(true);
  readonly lecture = signal<Lecture | null>(null);
  readonly slidesUrl = signal<string | null>(null);
  readonly videoUrl = signal<string | null>(null);
  readonly videoError = signal<string | null>(null);
  /** Drives the big play button. True until the video is actually running. */
  readonly videoPaused = signal(true);
  readonly completedAt = signal<string | null>(null);

  /**
   * Whether the notepad is open under the stage.
   *
   * Opened by the button, or by arriving with ?notes=1 — which is the link the
   * overview offers somebody who has written on this lecture before. See
   * EYE-64.
   */
  readonly notesOpen = signal(
    this.route.snapshot.queryParamMap.get('notes') === '1',
  );

  /** Which of the lecture's parts the stage is showing. */
  readonly view = signal<LectureView>('video');
  readonly viewLabels: Record<LectureView, string> = {
    video: 'Video',
    slides: 'Slides',
    transcript: 'Transcript',
  };
  readonly viewIcons: Record<LectureView, string> = {
    video: 'play_circle',
    slides: 'slideshow',
    transcript: 'subject',
  };

  /** Where the video is, in seconds. Drives the captions and the transcript. */
  readonly at = signal(0);
  readonly cues = signal<Cue[]>([]);
  readonly captionsOn = signal(true);
  readonly transcriptError = signal<string | null>(null);

  readonly player = viewChild<ElementRef<HTMLVideoElement>>('player');

  private has(kind: LectureAssetKind): boolean {
    return (this.lecture()?.assets ?? []).some((asset) => asset.kind === kind);
  }

  readonly hasVideo = computed(() => this.has('video'));
  readonly hasSlides = computed(() => this.has('presentation'));
  readonly hasTranscript = computed(() => this.has('transcript'));
  readonly hasQuiz = computed(() => (this.lecture()?.questionCount ?? 0) > 0);

  /** Whether finishing leads into a quiz or straight back to the overview. */
  readonly offersPostQuiz = computed(
    () => this.hasQuiz() && this.lecture()?.quizAvailability !== 'pre',
  );

  /** The parts this lecture actually has, in the order they are offered. */
  readonly views = computed<LectureView[]>(() =>
    (['video', 'slides', 'transcript'] as const).filter((option) =>
      option === 'video'
        ? this.hasVideo()
        : option === 'slides'
          ? this.hasSlides()
          : this.hasTranscript(),
    ),
  );

  /** The line being spoken, for the caption strip over the player. */
  readonly spokenNow = computed(() => {
    const at = this.at();
    // Only while it is actually being said: a caption that stays on screen
    // through a pause in the talk is a caption that is lying.
    const cue = this.cues().find((line) => at >= line.start && at <= line.end);
    return cue?.text ?? '';
  });

  /**
   * Whether to offer a way into the editor from here.
   *
   * Deliberately generous and deliberately harmless: the API decides who may
   * actually edit, and a draft is only visible to those people in the first
   * place. The worst this can do is show an Edit link that the editor screen
   * then refuses — far better than the author of a draft having no way back
   * to it, which is where this started.
   */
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

  readonly completed = computed(() => this.completedAt() !== null);

  constructor() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) this.load(id);
  }

  private load(id: string): void {
    this.api.get(id).subscribe({
      next: (lecture) => {
        this.lecture.set(lecture);
        this.loading.set(false);
        this.openSlides();
        // The page opens on the video, so its link is wanted straight away.
        // Nothing is downloaded until play is pressed; the link alone is
        // cheap, and waiting for a tab change to ask for it would put a
        // spinner where the lecture is meant to be.
        // Whatever the lecture leads with. Almost always the video; a lecture
        // that is only slides opens on them rather than on an empty stage.
        // Unless the link asked for a part by name — Review the slides on the
        // results page does, because the reader has already watched. EYE-62.
        const asked = this.route.snapshot.queryParamMap.get('view');
        const wanted = this.views().find((option) => option === asked);
        this.view.set(wanted ?? this.views()[0] ?? 'video');
        if (this.hasVideo()) this.openVideo();
        if (this.hasTranscript()) this.loadTranscript();
        this.markStarted(id);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.showHttpError(error, 'Could not open that lecture');
      },
    });
  }

  /**
   * No round trip to mint a link: the slides come from our own API, so the
   * address is known without asking for it. Whether the lecture may be read is
   * still decided by the server, on the request for the bytes. See EYE-24.
   */
  openSlides(): void {
    const lecture = this.lecture();
    if (!lecture || this.slidesUrl() || !this.hasSlides()) return;

    this.slidesUrl.set(this.api.fileContentUrl(lecture.id, 'presentation'));
  }

  openVideo(): void {
    const lecture = this.lecture();
    if (!lecture || this.videoUrl() || !this.hasVideo()) return;

    this.videoError.set(null);
    this.api.fileUrl(lecture.id, 'video').subscribe({
      next: ({ url }) => this.videoUrl.set(url),
      error: (error: unknown) => {
        // Shown inside the player's own box rather than only as a toast, so
        // the space does not sit empty with no explanation in it.
        this.videoError.set(
          this.notify.fromHttpError(error, 'Could not open the video'),
        );
      },
    });
  }

  /**
   * The transcript is fetched as text and parsed here rather than handed to a
   * `<track>` element. A track tag cannot carry our session, and the parsed
   * lines are what the Transcript tab needs anyway — the captions come free
   * from the same work. See EYE-34.
   */
  private loadTranscript(): void {
    const lecture = this.lecture();
    if (!lecture) return;

    this.http
      .get(this.api.fileContentUrl(lecture.id, 'transcript'), {
        responseType: 'text',
      })
      .subscribe({
        next: (text) => {
          const cues = parseTranscript(text);
          this.cues.set(cues);
          if (!cues.length) {
            this.transcriptError.set(
              'The transcript could be downloaded but not read. It may not be a VTT or SRT file.',
            );
          }
        },
        error: (error: unknown) =>
          this.transcriptError.set(
            this.notify.fromHttpError(error, 'Could not open the transcript'),
          ),
      });
  }

  /**
   * Clicking a line of the transcript moves the video to that moment — and
   * goes back to the video, because that is what anybody clicking a timestamp
   * meant. Seeking a player they cannot see would be an odd thing to do.
   */
  seekTo(seconds: number): void {
    const player = this.player()?.nativeElement;
    if (!player) return;

    this.view.set('video');
    player.currentTime = seconds;
    this.at.set(seconds);
    void player.play();
  }

  downloadSlides(): void {
    const lecture = this.lecture();
    if (lecture) this.save(this.api.fileDownloadUrl(lecture.id, 'presentation'));
  }

  downloadTranscript(): void {
    const lecture = this.lecture();
    if (lecture) this.save(this.api.fileDownloadUrl(lecture.id, 'transcript'));
  }

  /**
   * Fetched with the session and handed to the browser as a blob.
   *
   * A plain link would not carry the token — the file comes from our own API
   * now, which is the whole point of EYE-24 — so the bytes are fetched the
   * same way every other request is and only then saved.
   */
  private save(url: string): void {
    this.http.get(url, { responseType: 'blob', observe: 'response' }).subscribe({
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
        this.notify.showHttpError(error, 'Could not download that'),
    });
  }

  /**
   * Opening it counts as starting it. Quiet on failure: a learner reading a
   * lecture should not be interrupted because a progress note did not save.
   */
  private markStarted(lectureId: string): void {
    this.attempts.markStarted(lectureId).subscribe({
      next: (progress) => this.completedAt.set(progress.completedAt),
      error: () => undefined,
    });
  }

  /**
   * Done with the material.
   *
   * Still a deliberate click rather than something inferred from reaching the
   * end of the video — a reader who skims the slides and never presses play
   * has finished the lecture just as much — and it is what makes the quiz that
   * follows a post-lecture attempt.
   *
   * The move onward does not wait on the save being acknowledged for its
   * decision, but it does wait: the quiz's phase is read from the same record,
   * so leaving before it is written would ask the post-lecture questions and
   * file them as pre-lecture ones.
   */
  finish(): void {
    const lecture = this.lecture();
    if (!lecture) return;

    const onward = (): void => {
      if (this.offersPostQuiz()) {
        void this.router.navigate(['/app/lectures', lecture.id, 'quiz'], {
          queryParams: { flow: 'post' },
        });
      } else {
        void this.router.navigate(['/app/lectures', lecture.id]);
      }
    };

    if (this.completed()) {
      onward();
      return;
    }

    this.attempts.markCompleted(lecture.id).subscribe({
      next: (progress) => {
        this.completedAt.set(progress.completedAt);
        onward();
      },
      error: (error: unknown) =>
        this.notify.showHttpError(error, 'Could not save that'),
    });
  }
}
