import { afterNextRender, Component, ElementRef, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';

// The full-screen cue at the end of a rest (the overlay in docs/design/screens/SessionScreen.jsx): big enough to see
// from the bench in a dim gym, with the set to do next. A tap anywhere, "Next" or Escape closes it. Shown over
// everything, so it is a modal alert dialog with the focus on its button.
@Component({
  imports: [RadButton, RadIcon, TranslocoDirective],
  selector: 'app-rest-end-cue',
  templateUrl: './rest-end-cue.html',
  // A tap anywhere lands on the host; the keyboard has the button and Escape.
  host: { '(click)': 'dismissed.emit()', '(document:keydown.escape)': 'dismissed.emit()' },
})
export class RestEndCue {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);

  // The set to do next (`Set 2 · Bench press · 40 kg × 10`), or null once every set is logged.
  readonly nextSet = input.required<string | null>();
  readonly soundOn = input.required<boolean>();
  readonly dismissed = output();

  constructor() {
    afterNextRender(() => this.element.nativeElement.querySelector('button')?.focus());
  }
}
