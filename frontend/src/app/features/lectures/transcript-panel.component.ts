import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { Cue, timeLabel } from './transcript';

/**
 * The lecture as text, beside the video that is saying it.
 *
 * Two things a reader does with a transcript, and this is the second one:
 * while watching, they want captions; while studying, they want the whole
 * thing as text to scan, because finding the one sentence you half-remember is
 * faster by eye than by scrubbing a video. Clicking a line takes the video
 * there. See EYE-34.
 *
 * The line being spoken scrolls itself into view, but only while the reader is
 * not scrolling: following along is the point, and yanking the list back every
 * second while somebody is reading further down is the opposite of helpful.
 */
@Component({
  selector: 'el-transcript-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule, MatButtonModule],
  template: `
    <div class="head">
      <p class="count">{{ cues().length }} lines</p>

      <button
        mat-stroked-button
        type="button"
        class="follow"
        [class.on]="following()"
        (click)="following.set(!following())"
      >
        <mat-icon>{{ following() ? 'sync' : 'sync_disabled' }}</mat-icon>
        {{ following() ? 'Following the video' : 'Not following' }}
      </button>

      <span class="spacer"></span>

      @if (canDownload()) {
        <button mat-stroked-button type="button" (click)="download.emit()">
          <mat-icon>download</mat-icon>
          Download
        </button>
      }
    </div>

    <ol class="lines" #list>
      @for (cue of cues(); track cue.start; let i = $index) {
        <li>
          <button
            type="button"
            class="line"
            [class.here]="i === activeIndex()"
            [attr.data-at]="i"
            (click)="seek.emit(cue.start)"
          >
            <span class="at">{{ label(cue.start) }}</span>
            <span class="said">{{ cue.text }}</span>
          </button>
        </li>
      }
    </ol>
  `,
  styleUrl: './transcript-panel.component.scss',
})
export class TranscriptPanelComponent {
  readonly cues = input.required<Cue[]>();
  /** Where the video is, in seconds. */
  readonly at = input<number>(0);
  readonly canDownload = input<boolean>(false);

  readonly seek = output<number>();
  readonly download = output<void>();

  readonly list = viewChild<ElementRef<HTMLElement>>('list');
  readonly following = signal(true);

  readonly activeIndex = computed(() => {
    const at = this.at();
    const cues = this.cues();
    // The last line that has started. Not a line whose window contains the
    // moment: transcripts have gaps between cues, and during a gap the honest
    // answer is still the sentence that was just said rather than nothing.
    let active = -1;
    for (let i = 0; i < cues.length; i += 1) {
      if (cues[i].start <= at) active = i;
      else break;
    }
    return active;
  });

  constructor() {
    effect(() => {
      const index = this.activeIndex();
      if (!this.following() || index < 0) return;

      const list = this.list()?.nativeElement;
      const line = list?.querySelector<HTMLElement>(`[data-at="${index}"]`);
      line?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  label(seconds: number): string {
    return timeLabel(seconds);
  }
}
