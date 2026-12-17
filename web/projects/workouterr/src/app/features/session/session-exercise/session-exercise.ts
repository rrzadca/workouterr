import { Component, computed, inject, input, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import {
  routineEntryRequestRestSecondsDefault,
  type ExerciseResponse,
  type ExerciseSetResponse,
  type PreviousNumbersResponse,
  type SessionExerciseResponse,
  type SessionStartEntryResponse,
} from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatDaysAgo } from '../../../core/utils/format';
import { LiveSession } from '../services/live-session';
import { RestTimer } from '../services/rest-timer';
import {
  addSet,
  canAddSet,
  canRemoveExercise,
  canRemoveSet,
  canSkip,
  canSwap,
  canUndoSwap,
  changeSetOrTarget,
  hasValues,
  isSkipped,
  loggedSetCount,
  logSet,
  nextSet,
  removeExercise,
  removeSet,
  restoreExercise,
  skipExercise,
  targetOf,
  targetSetId,
  undoSwap,
  unlogSet,
  type SetValues,
  type TargetSource,
} from '../services/session-changes';
import { formatLoggedSets, formatSet, formatTarget, valueFormatOf } from '../services/session-format';
import { SetLine } from '../set-line/set-line';

// One exercise of the live session (docs/design/screens/SessionExercise.jsx): its name and target, the numbers from
// the previous session (the one the prefill came from) and its sets. Without history the first set sets the target
// (`targetSetId`): until a set is logged, every set not logged copies it. Below them "Note and mark" (the note only for
// a swapped or extra exercise) and the mid-session changes: a set more or less, swap, and skip (a routine entry's), undo the swap (a swapped one's) or
// remove (an extra one's); those that would throw logged sets away are off while one is. A skipped exercise shows as a
// single line with "Restore". The card of the exercise being done is highlighted. Changes go straight to the live
// session, which saves them; a swap asks the page, which picks the exercise, and so does the note and mark dialog:
// from the button, or by itself when logging a set leaves no set to log.
@Component({
  imports: [RadBadge, RadButton, RadIcon, SetLine, TranslocoDirective],
  selector: 'app-session-exercise',
  templateUrl: './session-exercise.html',
})
export class SessionExercise {
  private readonly liveSession = inject(LiveSession);
  private readonly restTimer = inject(RestTimer);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  readonly exercise = input.required<SessionExerciseResponse>();
  // The exercise as the library holds it: its metrics, steps and whether it is per side.
  readonly details = input.required<ExerciseResponse>();
  // The start data of the routine entry this exercise is or replaced (its rest time and sets); missing for an extra
  // one, or an entry removed from the routine since.
  readonly entry = input.required<SessionStartEntryResponse | undefined>();
  // The numbers of the session the target came from: the entry's, or for a swapped or extra exercise its own last
  // time anywhere.
  readonly previousNumbers = input.required<PreviousNumbersResponse | null>();
  // What the exercise started from (its routine entry's start data, or a swapped or extra one's prefill): whether its
  // target had history. Undefined when the start data is gone (an entry removed from the routine since).
  readonly prefill = input.required<TargetSource | undefined>();
  // The set to do next, when it is one of this exercise's.
  readonly nextSetId = input.required<string | null>();
  readonly swapRequested = output();
  // `afterLog`: by itself, after the exercise's last set to log; otherwise from the button.
  readonly noteAndMarkRequested = output<{ readonly afterLog: boolean }>();

  protected readonly target = computed(() => targetOf(this.exercise()));
  protected readonly weightStep = computed(() => this.details().weightStep ?? 1);
  protected readonly timeStep = computed(() => this.details().timeStepSeconds ?? 1);
  protected readonly skipped = computed(() => isSkipped(this.exercise()));
  // The set whose values are the target, if any: its steppers keep a target's limits.
  protected readonly targetSetId = computed(() => targetSetId(this.exercise(), this.prefill()));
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
  protected readonly valueFormat = computed(() =>
    valueFormatOf(this.details(), this.languages.language(), this.transloco),
  );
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
      ago: formatDaysAgo(previous.startedAt, previous.timeZone, new Date(), this.languages.language()),
      routineName: previous.isFromThisEntry ? null : previous.routineName,
      sets: formatLoggedSets(previous.sets, this.valueFormat()),
      note: previous.note,
    };
  });

  protected written(set: ExerciseSetResponse) {
    return formatSet(set, this.valueFormat());
  }

  protected changeSet(setId: string, values: SetValues) {
    const exerciseId = this.exercise().id;
    const prefill = this.prefill();
    this.liveSession.change((session) => changeSetOrTarget(session, exerciseId, setId, values, prefill));
  }

  // Logging a set starts the rest after it, with the entry's rest time (again, when a rest is running); an extra
  // exercise has the default one; the session's last set to log has no rest after it. When it leaves no set to log, whatever their order, the note and mark come next.
  protected log(setId: string) {
    const exerciseId = this.exercise().id;
    this.liveSession.change((session) => logSet(session, exerciseId, setId, new Date().toISOString()));
    const session = this.liveSession.session();
    if (!session) {
      return;
    }
    const restSeconds = this.entry()?.restSeconds ?? routineEntryRequestRestSecondsDefault;
    this.restTimer.start(session.id, nextSet(session) ? restSeconds : 0);
    const exercise = session.exercises.find((candidate) => candidate.id === exerciseId);
    if (exercise && loggedSetCount([exercise]) === exercise.sets.length) {
      this.noteAndMarkRequested.emit({ afterLog: true });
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
}
