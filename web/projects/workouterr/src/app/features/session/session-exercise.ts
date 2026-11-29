import { Component, computed, inject, input, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import {
  routineEntryRequestRestSecondsDefault,
  sessionExerciseRequestNoteMax,
  type ExerciseResponse,
  type ExerciseSetResponse,
  type PreviousNumbersResponse,
  type ProgressionMark,
  type SessionExerciseResponse,
  type SessionStartEntryResponse,
} from '@workouterr/api-client';
import { formatDaysAgo } from '../../shared/utils/format';
import { LiveSession } from './live-session';
import { RestTimer } from './rest-timer';
import {
  addSet,
  canAddSet,
  canRemoveExercise,
  canRemoveSet,
  canSkip,
  canSwap,
  canUndoSwap,
  changeNote,
  changeSet,
  changeTarget,
  hasValues,
  isSkipped,
  logSet,
  removeExercise,
  removeSet,
  restoreExercise,
  skipExercise,
  targetOf,
  undoSwap,
  unlogSet,
  type SetValues,
} from './session-changes';
import { formatLoggedSets, formatSet, formatTarget, type ValueFormat } from './session-format';
import { MetricSteppers } from './metric-steppers';
import { SetLine } from './set-line';

// Down, keep, up: the order the design shows them in.
const markOptions: readonly ProgressionMark[] = ['DECREASE', 'KEEP', 'INCREASE'];

// One exercise of the live session (docs/design/screens/SessionExercise.jsx): its name and target, the numbers from
// the previous session (the one the prefill came from), the target's steppers (a change there moves every set not
// yet logged), its sets, a note and, for a routine entry's exercise, the mark for the next session. Below them the
// mid-session changes: a set more or less, swap, and skip (a routine entry's), undo the swap (a swapped one's) or
// remove (an extra one's); those that would throw logged sets away are off while one is. A skipped exercise shows as a
// single line with "Restore". The card of the exercise being done is highlighted. Changes go straight to the live
// session, which saves them; a swap asks the page, which picks the exercise.
@Component({
  imports: [
    MetricSteppers,
    RadBadge,
    RadButton,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadFormInputText,
    RadIcon,
    SetLine,
    TranslocoDirective,
  ],
  selector: 'app-session-exercise',
  templateUrl: './session-exercise.html',
})
export class SessionExercise {
  private readonly liveSession = inject(LiveSession);
  private readonly restTimer = inject(RestTimer);
  private readonly transloco = inject(TranslocoService);

  protected readonly markOptions = markOptions;
  protected readonly noteMax = sessionExerciseRequestNoteMax;

  readonly exercise = input.required<SessionExerciseResponse>();
  // The exercise as the library holds it: its metrics, steps and whether it is per side.
  readonly details = input.required<ExerciseResponse>();
  // The start data of the routine entry this exercise is or replaced (its rest time and sets); missing for an extra
  // one, or an entry removed from the routine since.
  readonly entry = input.required<SessionStartEntryResponse | undefined>();
  // The numbers of the session the target came from: the entry's, or for a swapped or extra exercise its own last
  // time anywhere.
  readonly previousNumbers = input.required<PreviousNumbersResponse | null>();
  // Whether the user chose the mark (else it is pre-selected).
  readonly markChosen = input.required<boolean>();
  // The set to do next, when it is one of this exercise's.
  readonly nextSetId = input.required<string | null>();
  readonly swapRequested = output();

  protected readonly target = computed(() => targetOf(this.exercise()));
  protected readonly weightStep = computed(() => this.details().weightStep ?? 1);
  protected readonly timeStep = computed(() => this.details().timeStepSeconds ?? 1);
  protected readonly skipped = computed(() => isSkipped(this.exercise()));
  protected readonly can = computed(() => {
    const exercise = this.exercise();
    return {
      addSet: canAddSet(exercise),
      removeSet: canRemoveSet(exercise),
      swap: canSwap(exercise),
      skip: canSkip(exercise),
      undoSwap: canUndoSwap(exercise) && this.entry() !== undefined,
      remove: canRemoveExercise(exercise),
    };
  });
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
    const previous = this.previousNumbers();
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
  // Increase shown as pre-selected: every one of the routine's sets met the target.
  protected readonly markPreSelected = computed(() => !this.markChosen() && this.exercise().mark === 'INCREASE');

  protected written(set: ExerciseSetResponse) {
    return formatSet(set, this.valueFormat());
  }

  protected changeTarget(target: SetValues) {
    this.liveSession.change((session) => changeTarget(session, this.exercise().id, target));
  }

  protected changeSet(setId: string, values: SetValues) {
    this.liveSession.change((session) => changeSet(session, this.exercise().id, setId, values));
  }

  // Logging a set starts the rest after it, with the entry's rest time (again, when a rest is running); an extra
  // exercise has the default one.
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

  protected addSet() {
    this.liveSession.change((session) => addSet(session, this.exercise().id));
  }

  protected removeSet() {
    this.liveSession.change((session) => removeSet(session, this.exercise().id));
  }

  protected skip() {
    this.liveSession.change((session) => skipExercise(session, this.exercise().id));
  }

  protected restore() {
    this.liveSession.change((session) => restoreExercise(session, this.exercise().id, this.entry()?.sets ?? 1));
  }

  protected undoSwap() {
    const entry = this.entry();
    if (entry) {
      this.liveSession.change((session) => undoSwap(session, this.exercise().id, entry));
    }
  }

  protected remove() {
    this.liveSession.change((session) => removeExercise(session, this.exercise().id));
  }

  protected changeNote(note: string) {
    this.liveSession.change((session) => changeNote(session, this.exercise().id, note));
  }

  protected chooseMark(mark: ProgressionMark | null) {
    if (mark) {
      this.liveSession.chooseMark(this.exercise().id, mark);
    }
  }
}
