import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ThemeService } from '../../core/services/theme.service';

/**
 * The brandmark: the eye, from the real logo.
 *
 * It used to be an eye drawn here in SVG — a stand-in from the design system,
 * made before there was a logo to use. There is one now, so the stand-in is
 * gone and this points at the artwork itself. See brand/.
 *
 * Two files rather than one recoloured: the outline of the eye is the navy,
 * so on a dark background the symbol would lose its outline and float as a
 * globe with two commas beside it. A filter would not fix that either — the
 * blue and the green are meant to stay as they are.
 */
@Component({
  selector: 'el-eye-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <img
      class="eyemark"
      [src]="src()"
      [style.width.px]="size()"
      [style.height.px]="size()"
      alt=""
      aria-hidden="true"
      draggable="false"
    />
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        line-height: 0;
      }
      .eyemark {
        flex: none;
        display: block;
        /* The artwork carries its own air; letting it fill the box would make
           it a different size from everything else that uses this. */
        object-fit: contain;
      }
    `,
  ],
})
export class EyeLogoComponent {
  private readonly theme = inject(ThemeService);

  readonly size = input(30);

  readonly src = computed(() =>
    this.theme.theme() === 'dark'
      ? 'eyelecture-mark-dark.svg'
      : 'eyelecture-mark.svg',
  );
}
