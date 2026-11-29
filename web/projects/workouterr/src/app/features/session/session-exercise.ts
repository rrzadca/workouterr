import { Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import {
  routineEntryRequestRestSecondsDefault,
  type ExerciseResponse,
  type ExerciseSetResponse,
  type SessionExerciseResponse,
  type SessionStartEntryResponse,
} from '@workouterr/api-client';
import { formatDaysAgo } from '../../shared/utils/format';
import { LiveSession } from './live-session';
import { RestTimer } from './rest-timer';
import { changeSet, changeTarget, hasValues, logSet, targetOf, unlogSet, type SetValues } from './session-changes';
import { formatLoggedSets, formatSet, formatTarget, type ValueFormat } from './session-format';
import { MetricSteppers } from './metric-steppers';
import { SetLine } from './set-line';

// One exercise of the live session (docs/design/screens/SessionExercise.jsx): its name and target, the numbers from
// the previous session (the one the prefill came from), the target's steppers (a change there moves every set not
// yet logged) and its sets. The card of the exercise being done is highlighted. Changes go straight to the live
// session, which saves them.
@Component({
  imports: [MetricSteppers, RadIcon, SetLine, TranslocoDirective],
  selector: 'app-session-exercise',
  templateUrl: './session-exercise.html',
})
export class SessionExercise {
  private readonly liveSession = inject(LiveSession);
  private readonly restTimer = inject(RestTimer);
  private readonly transloco = inject(TranslocoService);

  readonly exercise = input.required<SessionExerciseResponse>();
  // The exercise as the library holds it: its metrics, steps and whether it is per side.
  readonly details = input.required<ExerciseResponse>();
  // The routine entry's start data (previous numbers); missing for an entry removed from the routine since.
  readonly entry = input.required<SessionStartEntryResponse | undefined>();
  // The set to do next, when it is one of this exercise's.
  readonly nextSetId = input.required<string | null>();

  protected readonly target = computed(() => targetOf(this.exercise()));
  protected readonly weightStep = computed(() => this.details().weightStep ?? 1);
  protected readonly timeStep = computed(() => this.details().timeStepSeconds ?? 1);
  protected readonly valueFormat = computed<ValueFormat>(() => ({
    metrics: this.details().metrics,
    perSide: this.details().perSide,
    language: this.transloco.getActiveLang(),
    translate: (key, params) => this.transloco.translate(key, params),
  }));
  // Null until every tracked metric of the target has a value.
  protected readonly targetSummary = computed(() =>
    hasValues(this.target(), this.details().metrics)
      ? formatTarget(this.exercise().sets.length, this.target(), this.valueFormat())
      : null,
  );
  protected readonly previous = computed(() => {
    const previous = this.entry()?.previous;
    if (!previous) {
      return null;
    }
    return {
      ago: formatDaysAgo(previous.startedAt, previous.timeZone, new Date(), this.transloco.getActiveLang()),
      routineName: previous.isFromThisEntry ? null : previous.routineName,
      sets: formatLoggedSets(previous.sets, this.valueFormat()),
      note: previous.note,
    };
  });

  protected written(set: ExerciseSetResponse) {
    return formatSet(set, this.valueFormat());
  }

  protected changeTarget(target: SetValues) {
    this.liveSession.change((session) => changeTarget(session, this.exercise().id, target));
  }

  protected changeSet(setId: string, values: SetValues) {
    this.liveSession.change((session) => changeSet(session, this.exercise().id, setId, values));
  }

  // Logging a set starts the rest after it, with this entry's rest time (again, when a rest is running).
  protected log(setId: string) {
    this.liveSession.change((session) => logSet(session, this.exercise().id, setId, new Date().toISOString()));
    const session = this.liveSession.session();
    if (session) {
      this.restTimer.start(session.id, this.entry()?.restSeconds ?? routineEntryRequestRestSecondsDefault);
    }
  }

  protected unlog(setId: string) {
    this.liveSession.change((session) => unlogSet(session, this.exercise().id, setId));
  }
}
