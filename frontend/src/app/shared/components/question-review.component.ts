import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { AttemptQuestion } from '../../core/models/lecture.model';

/** Answer keys. Past any sane question; reading past the end gives nothing. */
const LETTERS = [...'ABCDEFGHIJKL'];

/**
 * One answered question, reviewed.
 *
 * It is the design system's question card rather than a layout of its own. The
 * two screens that show this — the page you land on after submitting, and the
 * same attempt reopened later from My activity — had a copy of the markup each,
 * which is how one of them came to grow a coloured rail down its left edge that
 * nothing else in the product has. See EYE-25.
 *
 * Right and wrong are carried by the badges and by the key, not by a hue: the
 * card still reads when it is printed in grey, and to somebody who cannot tell
 * the two colours apart.
 */
@Component({
  selector: 'el-question-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatIconModule],
  template: `
    <div class="el-qcard">
      <div class="el-qcard-head">
        <span class="el-qcard-idx">Q{{ question().sortOrder + 1 }}</span>
        <span class="el-qcard-stem">{{ question().prompt }}</span>

        <!-- Said once, at the top, where the eye lands before it starts
             reading the answers. -->
        @if (question().chosenIndex === null) {
          <span class="el-badge el-badge-neutral verdict">Not answered</span>
        } @else if (correct()) {
          <span class="el-badge el-badge-success verdict">
            <mat-icon>check</mat-icon>
            Correct
          </span>
        } @else {
          <span class="el-badge el-badge-error verdict">
            <mat-icon>close</mat-icon>
            Incorrect
          </span>
        }
      </div>

      <div class="el-qcard-body">
        @for (option of question().options; track $index; let i = $index) {
          <div
            class="el-answer"
            [class.correct]="i === question().correctIndex"
            [class.chosen]="i === question().chosenIndex && !correct()"
          >
            <span class="key">{{ letterFor(i) }}</span>
            <span class="el-answer-label">
              <span class="txt">{{ option }}</span>
              @if (i === question().correctIndex) {
                <span class="el-badge el-badge-success">
                  <mat-icon>check</mat-icon>
                  Correct answer
                </span>
              }
              @if (i === question().chosenIndex && !correct()) {
                <span class="el-badge el-badge-warning">
                  <mat-icon>person</mat-icon>
                  Your answer
                </span>
              }
            </span>
          </div>
        }

        @if (question().explanation) {
          <div class="el-alert el-alert-info why">
            <mat-icon>lightbulb</mat-icon>
            <div>
              @if (answerKey()) {
                <strong>Why {{ answerKey() }}</strong>
              }
              {{ question().explanation }}
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .verdict {
      flex: none;
      align-self: flex-start;
    }

    .why {
      margin-top: var(--sp-4);
    }
  `,
})
export class QuestionReviewComponent {
  readonly question = input.required<AttemptQuestion>();

  readonly correct = computed(() => {
    const question = this.question();
    return (
      question.chosenIndex !== null &&
      question.chosenIndex === question.correctIndex
    );
  });

  /** "Why B" — or nothing, if the key was not sent with the attempt. */
  readonly answerKey = computed(() => {
    const index = this.question().correctIndex;
    return index === null ? null : this.letterFor(index);
  });

  letterFor(index: number): string {
    return LETTERS[index] ?? String(index + 1);
  }
}
