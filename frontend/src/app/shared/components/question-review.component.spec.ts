import { TestBed } from '@angular/core/testing';
import { describe, it, expect } from 'vitest';
import { QuestionReviewComponent } from './question-review.component';
import { AttemptQuestion } from '../../core/models/lecture.model';

/**
 * The card says right and wrong with badges and with the answer key rather
 * than with a coloured edge, so what these assert is the text on screen: it is
 * what survives being printed in grey, and it is what a reader who cannot tell
 * the two hues apart actually gets. See EYE-25.
 */
describe('QuestionReviewComponent', () => {
  const question = (overrides: Partial<AttemptQuestion> = {}): AttemptQuestion => ({
    sortOrder: 0,
    prompt: 'Which statement best reflects the role of intraocular pressure?',
    options: ['A normal IOP does not exclude glaucoma', 'An IOP under 21 rules it out'],
    chosenIndex: 0,
    correctIndex: 0,
    explanation: 'Pressure is a risk factor, not the diagnosis.',
    ...overrides,
  });

  const render = (value: AttemptQuestion): HTMLElement => {
    const fixture = TestBed.createComponent(QuestionReviewComponent);
    fixture.componentRef.setInput('question', value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('marks a right answer as correct, once', () => {
    const text = render(question()).textContent ?? '';

    expect(text).toContain('Correct');
    expect(text).not.toContain('Incorrect');
    expect(text).not.toContain('Your answer');
  });

  it('separates their pick from the right answer when they differ', () => {
    const text = render(question({ chosenIndex: 1 })).textContent ?? '';

    expect(text).toContain('Incorrect');
    expect(text).toContain('Correct answer');
    expect(text).toContain('Your answer');
  });

  it('says so when they left it blank, rather than calling it wrong', () => {
    const text = render(question({ chosenIndex: null })).textContent ?? '';

    expect(text).toContain('Not answered');
    expect(text).not.toContain('Your answer');
  });

  it('names the key in the explanation, so "Why B" means something', () => {
    const text = render(question({ chosenIndex: 1, correctIndex: 1 })).textContent ?? '';

    expect(text).toContain('Why B');
  });

  /** Nothing anywhere carries emphasis on one edge. */
  it('draws no coloured rail', () => {
    const element = render(question());
    const card = element.querySelector('.el-qcard');

    expect(card).not.toBeNull();
    expect(element.querySelector('.r-item')).toBeNull();
  });
});
