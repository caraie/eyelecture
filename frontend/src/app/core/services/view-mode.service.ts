import { Injectable, effect, signal } from '@angular/core';

const WIDE_KEY = 'eyelecture.wideMode';
const PANEL_KEY = 'eyelecture.lecturePanel';

/**
 * Whether the reader has asked for the width.
 *
 * Wide mode is not full screen, and the difference is what the reader is
 * doing. Full screen is for watching: the lecture and nothing else. Wide mode
 * is for working — the tabs, the transcript and the controls all stay, and
 * only the navigation gets out of the way, the way a video site widens its
 * player without taking over the screen.
 *
 * Remembered, because somebody who wants the wide layout wants it for every
 * lecture rather than for one, and asking again on each is a small insult.
 */
@Injectable({ providedIn: 'root' })
export class ViewModeService {
  readonly wide = signal(this.read(WIDE_KEY, false));

  /**
   * Whether the panel beside the player is open.
   *
   * Open to begin with: the objectives are what answers "is this the lecture I
   * want?", and somebody who has not asked for the width should be shown them
   * rather than have to go looking. Closed, the video takes the whole width.
   */
  readonly panel = signal(this.read(PANEL_KEY, true));

  constructor() {
    effect(() => this.write(WIDE_KEY, this.wide()));
    effect(() => this.write(PANEL_KEY, this.panel()));
  }

  toggle(): void {
    this.wide.update((wide) => !wide);
  }

  togglePanel(): void {
    this.panel.update((open) => !open);
  }

  private write(key: string, value: boolean): void {
    try {
      localStorage.setItem(key, value ? '1' : '0');
    } catch {
      // Private browsing, a full disk, a locked-down profile. Losing the
      // preference is not a reason to break the page.
    }
  }

  private read(key: string, fallback: boolean): boolean {
    try {
      const stored = localStorage.getItem(key);
      return stored === null ? fallback : stored === '1';
    } catch {
      return fallback;
    }
  }
}
