import { Component, computed, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  exerciseSetRequestRepsMax,
  exerciseSetRequestRepsMin,
  exerciseSetRequestTimeSecondsMax,
  exerciseSetRequestTimeSecondsMin,
  exerciseSetRequestWeightMax,
  exerciseSetRequestWeightMin,
  sessionExerciseRequestTargetRepsMax,
  sessionExerciseRequestTargetTimeSecondsMax,
  sessionExerciseRequestTargetWeightMax,
  sessionExerciseRequestTargetWeightMin,
  SessionExerciseRequest,
  type TrackedMetrics,
} from '@workouterr/api-client';
import { tracksReps, tracksTime, tracksWeight } from '@workouterr/domain';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal, formatSeconds, parseSeconds, parseWeight } from '../../../core/utils/format';
import { Stepper } from '../../routines/stepper/stepper';
import type { SetValues } from '../services/session-changes';

// orval writes no constant for a minimum of 1, so the target's are read from its zod schema (unwrapping `.nullish()`),
// as the routine editor reads its sets minimum. Without one there, a target goes as low as a set.
const targetFields = SessionExerciseRequest.shape;
const targetRepsMin = targetFields.targetReps.unwrap().unwrap().minValue ?? exerciseSetRequestRepsMin;
const targetTimeSecondsMin =
  targetFields.targetTimeSeconds.unwrap().unwrap().minValue ?? exerciseSetRequestTimeSecondsMin;

// A set's or a target's values, one stepper per tracked metric (docs/design/screens/kit.jsx: MetricSteppers): weight
// and reps, reps, time, or weight and time. + and − move by the exercise's step (1 for reps); the limits are the API's,
// for a set (0 reps or 0 s is a failed attempt) or for a target (at least 1: the first set, while it sets the target).
// No units, so a set's steppers and its log button fit on one line.
@Component({
  imports: [Stepper, TranslocoDirective],
  selector: 'app-metric-steppers',
  templateUrl: './metric-steppers.html',
  host: { class: 'flex flex-wrap items-center gap-2' },
})
export class MetricSteppers {
  private readonly languages = inject(LanguageService);

  readonly values = input.required<SetValues>();
  readonly metrics = input.required<TrackedMetrics>();
  readonly weightStep = input.required<number>();
  readonly timeStep = input.required<number>();
  readonly limits = input.required<'set' | 'target'>();
  // What the values belong to, for screen readers: "Set 2".
  readonly label = input.required<string>();
  readonly valuesChange = output<SetValues>();

  protected readonly parseWeight = parseWeight;
  protected readonly formatSeconds = formatSeconds;
  protected readonly parseSeconds = parseSeconds;

  protected readonly tracksWeight = computed(() => tracksWeight(this.metrics()));
  protected readonly tracksReps = computed(() => tracksReps(this.metrics()));
  protected readonly tracksTime = computed(() => tracksTime(this.metrics()));

  // A new function when the language changes, so the steppers write their weights again (2.5 or 2,5).
  protected readonly formatWeight = computed(() => {
    const language = this.languages.language();
    return (weight: number) => formatDecimal(weight, language);
  });

  protected readonly weightLimits = computed(() =>
    this.limits() === 'set'
      ? { min: exerciseSetRequestWeightMin, max: exerciseSetRequestWeightMax }
      : { min: sessionExerciseRequestTargetWeightMin, max: sessionExerciseRequestTargetWeightMax },
  );

  protected readonly repsLimits = computed(() =>
    this.limits() === 'set'
      ? { min: exerciseSetRequestRepsMin, max: exerciseSetRequestRepsMax }
      : { min: targetRepsMin, max: sessionExerciseRequestTargetRepsMax },
  );

  protected readonly timeLimits = computed(() =>
    this.limits() === 'set'
      ? { min: exerciseSetRequestTimeSecondsMin, max: exerciseSetRequestTimeSecondsMax }
      : { min: targetTimeSecondsMin, max: sessionExerciseRequestTargetTimeSecondsMax },
  );

  protected change(values: Partial<SetValues>) {
    this.valuesChange.emit({ ...this.values(), ...values });
  }
}
