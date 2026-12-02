import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { LecturesService } from '../../core/services/lectures.service';
import { LectureBankService } from '../../core/services/lecture-bank.service';
import { NotificationService } from '../../core/services/notification.service';
import {
  ASSET_RULES,
  Lecture,
  LectureAssetKind,
} from '../../core/models/lecture.model';
import { Section } from '../../core/models/lecture-bank.model';
import { QuizEditorComponent } from './quiz-editor.component';
import { CoAuthorsComponent } from './co-authors.component';

/**
 * Everything about one lecture that its author can change, including the files.
 *
 * Uploads go from here straight to storage; the API only issues the link and
 * then confirms the object arrived. A failure leaves the rest of the form
 * untouched and the previous file in place, so "try that again" really is just
 * that — which is the whole reason the old file is not deleted until the new
 * one is confirmed.
 */
@Component({
  selector: 'el-lecture-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    MatIconModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatProgressSpinnerModule,
    MatProgressBarModule,
    QuizEditorComponent,
    CoAuthorsComponent,
  ],
  templateUrl: './lecture-editor.component.html',
  styleUrl: './lecture-editor.component.scss',
})
export class LectureEditorComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(LecturesService);
  private readonly bank = inject(LectureBankService);
  private readonly notify = inject(NotificationService);

  readonly rules = ASSET_RULES;
  /**
   * Typed here rather than inline in the template, where it would be string[].
   *
   * The video is first because it is the lecture: the order of the slots is
   * the clearest statement this form makes about what matters, and it used to
   * say the deck. See EYE-26.
   */
  readonly kinds: LectureAssetKind[] = [
    'video',
    'presentation',
    'transcript',
    'tile',
  ];

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly lecture = signal<Lecture | null>(null);
  readonly sections = signal<Section[]>([]);

  /** The form's own copy, so a failed save does not half-update the screen. */
  readonly title = signal('');
  /** One objective per entry. An empty one is a line being written. */
  readonly objectives = signal<string[]>([]);
  readonly authorName = signal('');
  readonly subsectionId = signal('');

  /** Upload in flight: which file, and how far along. */
  readonly uploading = signal<LectureAssetKind | null>(null);
  readonly progress = signal(0);
  /** The bytes are up and the server is turning the deck into a PDF. */
  readonly converting = signal(false);

  readonly isPublished = computed(() => this.lecture()?.status === 'published');
  readonly hasVideo = computed(() =>
    (this.lecture()?.assets ?? []).some((a) => a.kind === 'video'),
  );

  constructor() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) this.load(id);

    this.bank.sections().subscribe({
      next: (sections) => this.sections.set(sections),
      error: (error: unknown) =>
        this.notify.showHttpError(error, 'Could not load the shelves'),
    });
  }

  private load(id: string): void {
    this.api.get(id).subscribe({
      next: (lecture) => {
        this.apply(lecture);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.notify.showHttpError(error, 'Could not open that lecture');
      },
    });
  }

  private apply(lecture: Lecture): void {
    this.lecture.set(lecture);
    this.title.set(lecture.title);
    // One empty line when there are none, so the author has something to type
    // in rather than a button to press before they can start.
    this.objectives.set(
      lecture.objectives.length ? [...lecture.objectives] : [''],
    );
    this.authorName.set(lecture.authorName ?? '');
    this.subsectionId.set(lecture.subsectionId);
  }

  // --- Objectives -------------------------------------------------------------

  setObjective(index: number, text: string): void {
    this.objectives.update((lines) =>
      lines.map((line, at) => (at === index ? text : line)),
    );
  }

  /** Enter at the end of a line starts the next one, where the caret goes. */
  addObjective(after?: number): void {
    this.objectives.update((lines) => {
      const at = after === undefined ? lines.length : after + 1;
      return [...lines.slice(0, at), '', ...lines.slice(at)];
    });
  }

  removeObjective(index: number): void {
    this.objectives.update((lines) => {
      const left = lines.filter((_, at) => at !== index);
      // Never nothing: an empty list leaves the author with no line to type in.
      return left.length ? left : [''];
    });
  }

  moveObjective(index: number, by: number): void {
    const to = index + by;
    this.objectives.update((lines) => {
      if (to < 0 || to >= lines.length) return lines;
      const moved = [...lines];
      [moved[index], moved[to]] = [moved[to], moved[index]];
      return moved;
    });
  }

  assetOf(kind: LectureAssetKind) {
    return (this.lecture()?.assets ?? []).find((asset) => asset.kind === kind);
  }

  save(): void {
    const lecture = this.lecture();
    if (!lecture || this.saving()) return;

    this.saving.set(true);
    this.api
      .update(lecture.id, {
        title: this.title().trim(),
        // Blank lines are dropped rather than saved: an empty bullet is
        // something the author was in the middle of.
        objectives: this.objectives().map((line) => line.trim()).filter(Boolean),
        authorName: this.authorName().trim() || null,
        subsectionId: this.subsectionId(),
      })
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.apply(updated);
          this.notify.success('Saved');
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.notify.showHttpError(error, 'Could not save that');
        },
      });
  }

  /** Hand the lecture to whoever actually wrote it. */
  changeAuthor(authorId: string): void {
    const lecture = this.lecture();
    if (!lecture) return;

    this.api.update(lecture.id, { authorId }).subscribe({
      next: (updated) => {
        this.apply(updated);
        this.notify.success(
          `${updated.authorName ?? 'They'} is now the author`,
        );
      },
      error: (error: unknown) =>
        this.notify.showHttpError(error, 'Could not change the author'),
    });
  }

  /** Which slot a file is currently hovering over, for the drop outline. */
  readonly dragOver = signal<LectureAssetKind | null>(null);

  /**
   * Dropping a file on a slot does exactly what its Upload button does.
   *
   * `dragover` has to be cancelled for a drop to be allowed at all, and
   * without that the browser navigates away to display the file — taking the
   * half-filled form with it.
   */
  onDragOver(kind: LectureAssetKind, event: DragEvent): void {
    event.preventDefault();
    if (this.uploading()) return;
    this.dragOver.set(kind);
  }

  onDragLeave(kind: LectureAssetKind): void {
    if (this.dragOver() === kind) this.dragOver.set(null);
  }

  onDrop(kind: LectureAssetKind, event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(null);
    if (this.uploading()) return;

    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!files.length) return;
    if (files.length > 1) {
      this.notify.info(
        `One file per slot — taking ${files[0].name} and leaving the rest.`,
      );
    }

    const file = files[0];
    // The same rule the file picker enforces, applied here too: a drop
    // bypasses `accept` entirely, so without this the server would be the
    // first thing to say no, after the whole file had gone up.
    if (!this.accepts(kind, file)) {
      this.notify.error(`${file.name} is not ${this.rules[kind].takes}.`);
      return;
    }

    this.send(kind, file);
  }

  /** Does this file match the slot's `accept` list, by type or by extension? */
  private accepts(kind: LectureAssetKind, file: File): boolean {
    const patterns = this.rules[kind].accept
      .split(',')
      .map((pattern) => pattern.trim().toLowerCase())
      .filter(Boolean);
    const name = file.name.toLowerCase();
    const type = file.type.toLowerCase();

    return patterns.some((pattern) =>
      pattern.startsWith('.') ? name.endsWith(pattern) : type === pattern,
    );
  }

  pick(kind: LectureAssetKind, input: HTMLInputElement): void {
    const file = input.files?.[0];
    // Clearing it means picking the same file twice in a row still fires a
    // change event, which is how somebody retries after a failed upload.
    input.value = '';
    if (!file) return;

    this.send(kind, file);
  }

  /** The upload itself, shared by the file picker and by dropping a file. */
  private send(kind: LectureAssetKind, file: File): void {
    const lecture = this.lecture();
    if (!lecture) return;

    this.uploading.set(kind);
    this.progress.set(0);
    this.converting.set(false);

    this.api.upload(lecture.id, kind, file).subscribe({
      next: (event) => {
        if ('progress' in event) {
          this.progress.set(event.progress);
          return;
        }
        if ('converting' in event) {
          this.progress.set(100);
          this.converting.set(true);
          return;
        }
        this.clearUpload();
        this.apply(event.lecture);

        const asset = event.lecture.assets.find((a) => a.kind === kind);
        if (asset?.conversionStatus === 'failed') {
          // The upload itself worked — it is the conversion that did not, and
          // the deck is still there to try again with.
          this.notify.error(
            asset.conversionError ?? 'The deck could not be turned into a PDF',
          );
        } else {
          this.notify.success(`${file.name} uploaded`);
        }
      },
      error: (error: unknown) => {
        this.clearUpload();
        this.notify.showHttpError(error, `Could not upload ${file.name}`);
      },
    });
  }

  private clearUpload(): void {
    this.uploading.set(null);
    this.progress.set(0);
    this.converting.set(false);
  }

  retryConversion(kind: LectureAssetKind): void {
    const lecture = this.lecture();
    if (!lecture) return;

    this.converting.set(true);
    this.api.retryConversion(lecture.id, kind).subscribe({
      next: (updated) => {
        this.converting.set(false);
        this.apply(updated);

        const asset = updated.assets.find((a) => a.kind === kind);
        if (asset?.conversionStatus === 'failed') {
          this.notify.error(
            asset.conversionError ?? 'It failed again',
          );
        } else {
          this.notify.success('Converted');
        }
      },
      error: (error: unknown) => {
        this.converting.set(false);
        this.notify.showHttpError(error, 'Could not convert that deck');
      },
    });
  }

  /** Download the deck as it was uploaded, rather than the PDF made from it. */
  downloadOriginal(kind: LectureAssetKind): void {
    const lecture = this.lecture();
    if (!lecture) return;

    this.api.originalUrl(lecture.id, kind).subscribe({
      next: ({ url }) => window.open(url, '_blank', 'noopener'),
      error: (error: unknown) =>
        this.notify.showHttpError(error, 'Could not fetch that file'),
    });
  }

  removeFile(kind: LectureAssetKind): void {
    const lecture = this.lecture();
    if (!lecture) return;

    this.api.removeFile(lecture.id, kind).subscribe({
      next: (updated) => {
        this.apply(updated);
        this.notify.info('File removed');
      },
      error: (error: unknown) =>
        this.notify.showHttpError(error, 'Could not remove that file'),
    });
  }

  publish(): void {
    const lecture = this.lecture();
    if (!lecture) return;

    this.api.publish(lecture.id).subscribe({
      next: (updated) => {
        this.apply(updated);
        this.notify.success('Published — learners can see it now');
      },
      error: (error: unknown) =>
        this.notify.showHttpError(error, 'Could not publish that lecture'),
    });
  }

  unpublish(): void {
    const lecture = this.lecture();
    if (!lecture) return;

    this.api.unpublish(lecture.id).subscribe({
      next: (updated) => {
        this.apply(updated);
        this.notify.info('Back to a draft — learners no longer see it');
      },
      error: (error: unknown) =>
        this.notify.showHttpError(error, 'Could not unpublish that lecture'),
    });
  }

  remove(): void {
    const lecture = this.lecture();
    if (!lecture) return;

    this.api.remove(lecture.id).subscribe({
      next: () => {
        this.notify.info(`${lecture.title} deleted`);
        void this.router.navigate(['/app/lectures/mine']);
      },
      error: (error: unknown) =>
        this.notify.showHttpError(error, 'Could not delete that lecture'),
    });
  }

  sizeLabel(bytes: number): string {
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
    if (mb >= 1) return `${Math.round(mb)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
}
