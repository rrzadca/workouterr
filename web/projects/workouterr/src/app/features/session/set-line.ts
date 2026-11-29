import { Component, computed, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { ExerciseSetResponse, TrackedMetrics } from '@workouterr/api-client';
import { MetricSteppers } from './metric-steppers';
import { hasValues, type SetValues } from './session-changes';

// One set of an exercise (docs/design/screens/kit.jsx: SetLine). Not logged yet, it shows its values with steppers
// and a log button: a prefilled set is logged with one tap. Logged, it shows what was done, with an undo button that
// makes it editable again. The next set to do is highlighted and its log button is the primary one. A set missing a
// value (its exercise's target not entered yet) can't be logged.
@Component({
  imports: [MetricSteppers, RadButton, RadIcon, TranslocoDirective],
  selector: 'app-set-line',
  templateUrl: './set-line.html',
})
export class SetLine {
  readonly set = input.required<ExerciseSetResponse>();
  readonly position = input.required<number>();
  readonly isNext = input.required<boolean>();
  readonly metrics = input.required<TrackedMetrics>();
  readonly weightStep = input.required<number>();
  readonly timeStep = input.required<number>();
  // The set's values as written, for a logged set (`40 kg × 10`).
  readonly written = input.required<string>();
  readonly valuesChange = output<SetValues>();
  readonly log = output();
  readonly unlog = output();

  protected readonly canLog = computed(() => hasValues(this.set(), this.metrics()));
}
