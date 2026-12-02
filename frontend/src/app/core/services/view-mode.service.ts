import { Injectable, effect, signal } from '@angular/core';

const WIDE_KEY = 'eyelecture.wideMode';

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
  readonly wide = signal(this.read());

  constructor() {
    effect(() => {
      const wide = this.wide();
      try {
        localStorage.setItem(WIDE_KEY, wide ? '1' : '0');
      } catch {
        // Private browsing, a full disk, a locked-down profile. Losing the
        // preference is not a reason to break the page.
      }
    });
  }

  toggle(): void {
    this.wide.update((wide) => !wide);
  }

  private read(): boolean {
    try {
      return localStorage.getItem(WIDE_KEY) === '1';
    } catch {
      return false;
    }
  }
}
