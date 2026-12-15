import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { Subject, debounceTime, switchMap } from 'rxjs';
import { LectureNotesService } from '../../core/services/lecture-notes.service';
import { NotificationService } from '../../core/services/notification.service';

type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

/**
 * A sheet of ruled paper, under the video.
 *
 * Under rather than over: the video is the thing being annotated, and a modal
 * covers the very thing you are writing about. It opens, it pushes the page
 * down, and the player keeps playing. See EYE-64.
 *
 * The paper is drawn by the textarea's own background — two gradients, a rule
 * every line and one margin down the left — with `background-attachment: local`
 * so the lines scroll with the writing instead of staying put behind it. The
 * rules are at the line height exactly, which is why both are stated in pixels
 * here and why neither can be changed without the other.
 *
 * Saving is on a timer rather than a button: a notepad that needs saving is a
 * notepad that loses notes. Nine hundred milliseconds after the last keystroke
 * the whole sheet goes up, and the line under the paper says where that got to.
 */
@Component({
  selector: 'el-notes-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, MatButtonModule],
  template: `
    <section class="pad">
      <header class="pad-head">
        <mat-icon>edit_note</mat-icon>
        <h2 class="pad-title">Your notes</h2>
        <span class="pad-state" [class.failed]="state() === 'failed'">
          {{ stateLabel() }}
        </span>
        <button
          mat-icon-button
          type="button"
          aria-label="Close the notes"
          (click)="closed.emit()"
        >
          <mat-icon>close</mat-icon>
        </button>
      </header>

      <textarea
        class="sheet"
        [value]="body()"
        [attr.aria-label]="'Your notes on this lecture'"
        placeholder="Write as you watch. Only you can see this."
        spellcheck="true"
        (input)="type($any($event.target).value)"
      ></textarea>
    </section>
  `,
  styles: [
    `
      :host {
        display: block;
        /* Paper, and the two lines ruled on it. Warm rather than white: a
           sheet that is the same colour as the page it sits on is not a
           sheet. */
        --paper: #fdfbf3;
        --paper-rule: #d3dfea;
        --paper-margin: #eec3bb;
        --paper-ink: #1d2733;
        --rule-step: 30px;
        --rule-gap: 29px;
        /* Narrow enough to leave the writing room in a 360px column, wide
           enough that the margin reads as a margin. */
        --pad-left: 44px;
        --margin-x: 34px;
      }

      :host-context([data-theme='dark']) {
        --paper: #1b1e24;
        --paper-rule: #2f3843;
        --paper-margin: #4b3a38;
        --paper-ink: #e6e9ee;
      }

      /* A column, so that beside the stage the sheet takes whatever height is
         left after the heading — the paper ends where the video ends. */
      .pad {
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 320px;
        border: 1px solid var(--md-sys-color-outline-variant);
        border-radius: var(--md-sys-shape-corner-lg);
        background: var(--paper);
        box-shadow: var(--md-sys-elevation-1);
        overflow: hidden;
      }

      .pad-head {
        flex: none;
        display: flex;
        align-items: center;
        gap: var(--sp-2);
        padding: 6px 6px 6px var(--sp-4);
        border-bottom: 1px solid var(--paper-rule);
        /* Just off the paper, like the board of a notepad. */
        background: color-mix(in srgb, var(--paper) 86%, var(--md-sys-color-surface));

        mat-icon {
          font-size: 20px;
          width: 20px;
          height: 20px;
          color: var(--md-sys-color-on-surface-variant);
        }
      }

      .pad-title {
        flex: 1;
        margin: 0;
        font-size: 14px;
        font-weight: 600;
        color: var(--paper-ink);
      }

      .pad-state {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-muted);

        &.failed {
          color: var(--md-sys-color-error);
        }
      }

      .sheet {
        display: block;
        flex: 1;
        width: 100%;
        min-height: 260px;
        box-sizing: border-box;
        padding: 0 var(--sp-4) var(--sp-5) var(--pad-left);
        border: 0;
        /* The panel's height comes from the stage beside it; a drag handle on
           the corner would only fight that. */
        resize: none;
        overflow-y: auto;

        font: inherit;
        font-size: 15px;
        line-height: var(--rule-step);
        color: var(--paper-ink);

        /* The margin down the left, then a rule under every line. local, so
           the paper scrolls with the writing. */
        background-color: var(--paper);
        background-image:
          linear-gradient(
            to right,
            transparent 0,
            transparent var(--margin-x),
            var(--paper-margin) var(--margin-x),
            var(--paper-margin) calc(var(--margin-x) + 1px),
            transparent calc(var(--margin-x) + 1px)
          ),
          repeating-linear-gradient(
            to bottom,
            transparent 0,
            transparent var(--rule-gap),
            var(--paper-rule) var(--rule-gap),
            var(--paper-rule) var(--rule-step)
          );
        background-attachment: local;

        &::placeholder {
          color: var(--md-sys-color-on-surface-muted);
        }

        &:focus {
          outline: none;
        }
      }
    `,
  ],
})
export class NotesPanelComponent {
  private readonly api = inject(LectureNotesService);
  private readonly notify = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  readonly lectureId = input.required<string>();
  readonly closed = output<void>();
  /** Fires once the sheet is known, so the opener can say whether it is empty. */
  readonly loaded = output<boolean>();

  readonly body = signal('');
  readonly state = signal<SaveState>('idle');
  readonly savedAt = signal<string | null>(null);

  private readonly typed = new Subject<string>();

  readonly stateLabel = computed(() => {
    switch (this.state()) {
      case 'saving':
        return 'Saving…';
      case 'saved':
        return 'Saved';
      case 'failed':
        return 'Not saved';
      default:
        return this.savedAt() ? 'Saved' : '';
    }
  });

  constructor() {
    // The sheet is fetched when the id arrives, which is also how reopening
    // the panel picks up anything written on another device.
    effect(() => {
      const id = this.lectureId();
      if (!id) return;

      this.api.read(id).subscribe({
        next: (note) => {
          this.body.set(note.body);
          this.savedAt.set(note.updatedAt);
          this.loaded.emit(note.body.trim().length > 0);
        },
        error: (error: unknown) =>
          this.notify.showHttpError(error, 'Could not open your notes'),
      });
    });

    this.typed
      .pipe(
        debounceTime(900),
        switchMap((body) => {
          this.state.set('saving');
          return this.api.save(this.lectureId(), body);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (note) => {
          this.savedAt.set(note.updatedAt);
          this.state.set('saved');
        },
        // Quiet on screen except for the word under the paper: a toast every
        // time the network blinks, while somebody is typing, is worse than the
        // problem. The text itself is still in the box.
        error: () => this.state.set('failed'),
      });
  }

  type(value: string): void {
    this.body.set(value);
    this.state.set('idle');
    this.typed.next(value);
  }
}
