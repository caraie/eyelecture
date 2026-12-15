import { Injectable, effect, signal } from '@angular/core';

const WIDE_KEY = 'eyelecture.wideMode';
const RAIL_KEY = 'eyelecture.navRail';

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
   * Whether the navigation is collapsed to a rail of icons.
   *
   * Not the same as wide mode, which takes the navigation away entirely. The
   * rail is for somebody who wants the width *and* wants to get to the bank in
   * one click; wide mode is for somebody who wants to watch. Remembered for
   * the same reason: it is a habit, not a per-page decision. See EYE-73.
   */
  readonly rail = signal(this.read(RAIL_KEY, false));

  constructor() {
    effect(() => this.write(WIDE_KEY, this.wide()));
    effect(() => this.write(RAIL_KEY, this.rail()));
  }

  toggle(): void {
    this.wide.update((wide) => !wide);
  }

  toggleRail(): void {
    this.rail.update((railed) => !railed);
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
