import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormInputCheckbox } from '@rrzadca/radinf-ui/form-inputs/form-input-checkbox';
import {
  routineEntryRequestRestSecondsDefault,
  routineEntryRequestRestSecondsMax,
  routineEntryRequestRestSecondsMin,
  routineEntryRequestSetsMax,
  type ExerciseResponse,
  type SessionExerciseResponse,
} from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { formatSeconds, parseSeconds } from '../../../core/utils/format';
import { pluralKey } from '../../../core/utils/plural';
import { isEmptyLadder, ladderUnits, newLadderFor, withRungs } from '../../routines/ladder';
import { LadderEditor } from '../../routines/ladder-editor/ladder-editor';
import { RoutineApi } from '../../routines/routine-api';
import { restStepSeconds } from '../../routines/routine-editor-dialog/routine-editor-dialog';
import { Stepper } from '../../routines/stepper/stepper';
import { LiveSession, SessionReloadedError } from '../services/live-session';
import {
  isNewToRoutine,
  routineWithSaved,
  setChangeOf,
  type ExerciseToSave,
  type SetChange,
} from '../services/save-to-routine';
import { canAddExercise, hasLoggedSet, loggedSetCount, setCount } from '../services/session-changes';
import {
  formatClock,
  formatLoggedSets,
  fromDateTimeLocal,
  toDateTimeLocal,
  valueFormatOf,
} from '../services/session-format';

export interface FinishSessionDialogData {
  // Every exercise, archived ones too, for each one's name, metrics and steps.
  readonly exercises: ReadonlyMap<string, ExerciseResponse>;
  // Why it opens: the user asked to finish; every set is logged (`completed`: the summary); or the session looks
  // forgotten, with the last logged set's time, suggested as the finish time.
  readonly reason: 'asked' | 'completed' | { readonly forgottenSince: string };
}

// What it closes with: nothing when the session goes on as it is (back, Escape, the backdrop).
export type FinishSessionDialogResult = 'finished' | 'addExercise';

// One swapped or extra exercise the dialog offers to save into the routine, as the user sets it.
interface SaveRow extends ExerciseToSave {
  readonly kind: 'exercise';
  readonly details: ExerciseResponse | undefined;
  readonly replacedName: string | null;
  readonly chosen: boolean;
}

// A routine exercise whose number of sets the dialog offers to change in the routine: yes or no, nothing to set.
interface SetChangeRow extends SetChange {
  readonly kind: 'sets';
  readonly textKey: string;
  readonly chosen: boolean;
}

// The `aria-describedby` target the pages pass when they open this dialog.
export const finishSessionDescriptionId = 'finish-session-description';

// Finishing the session (docs/design/screens/SessionScreen.jsx, the finish dialog; project scope, Session tracking →
// finishing, forgotten session). It says how many sets were logged (the others are ignored) and offers to save each
// swapped or extra exercise that was done into the routine, with its sets, rest time and progression; a swap takes the
// place of the entry it replaced. A changed number of sets is offered too, unticked: it is often for one day
// (task 114). For a forgotten session it asks "Finish this session?" with the last logged set's time as the finish time, editable. Once the session's last set is logged it is the summary instead: the time, and what
// was logged for each exercise, with "Add exercise" (the page picks it) beside "Finish session". Finishing saves the session first, then the routine: when only the routine fails,
// the session stays finished and the dialog offers to try the routine again.
@Component({
  imports: [
    RadButton,
    RadDialogFooter,
    RadDialogTitle,
    RadFormInputCheckbox,
    LadderEditor,
    Stepper,
    TranslocoDirective,
  ],
  selector: 'app-finish-session-dialog',
  templateUrl: './finish-session-dialog.html',
})
export class FinishSessionDialog {
  private readonly dialogRef = inject<RadDialogRef<FinishSessionDialogResult>>(RadDialogRef);
  private readonly liveSession = inject(LiveSession);
  private readonly routineApi = inject(RoutineApi);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly data = inject<FinishSessionDialogData>(RAD_DIALOG_DATA);
  private readonly forgottenSince = typeof this.data.reason === 'object' ? this.data.reason.forgottenSince : null;
  protected readonly completed = this.data.reason === 'completed';
  protected readonly descriptionId = finishSessionDescriptionId;
  protected readonly limits = {
    setsMax: routineEntryRequestSetsMax,
    restMin: routineEntryRequestRestSecondsMin,
    restMax: routineEntryRequestRestSecondsMax,
    restStep: restStepSeconds,
  };
  protected readonly formatSeconds = formatSeconds;
  protected readonly parseSeconds = parseSeconds;
  protected readonly ladderUnits = ladderUnits;
  protected readonly withRungs = withRungs;
  private readonly session = this.liveSession.session();
  protected readonly routineName = this.session?.routineName ?? '';
  protected readonly logged = loggedSetCount(this.session?.exercises ?? []);
  protected readonly total = setCount(this.session?.exercises ?? []);
  protected readonly canAddExercise = this.session !== null && canAddExercise(this.session);
  // The summary: how long the session took so far, and each exercise's logged sets (`10 · 10 · 9 @ 40 kg`).
  protected readonly elapsed = this.session ? formatClock(Date.now() - Date.parse(this.session.startedAt)) : '';
  protected readonly summary = (this.session?.exercises ?? []).filter(hasLoggedSet).map((exercise) => {
    const details = this.data.exercises.get(exercise.exerciseId);
    const logged = exercise.sets.filter((set) => set.loggedAt !== null);
    return {
      id: exercise.id,
      name: exercise.exerciseName,
      sets: details
        ? formatLoggedSets(logged, valueFormatOf(details, this.languages.language(), this.transloco))
        : String(logged.length),
    };
  });
  // The earliest finish time the field allows (the API refuses one before the start) and the latest (now).
  protected readonly earliest = this.session ? toDateTimeLocal(this.session.startedAt) : '';
  protected readonly latest = toDateTimeLocal(new Date().toISOString());
  protected readonly forgottenAt = this.forgottenSince
    ? new Intl.DateTimeFormat(this.languages.language(), { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(this.forgottenSince),
      )
    : null;

  // What finishing can save into the routine, in the session's order.
  protected readonly rows = signal<readonly (SaveRow | SetChangeRow)[]>(
    (this.session?.exercises ?? []).flatMap((exercise) => this.rowOf(exercise) ?? []),
  );
  protected readonly finishTime = signal(this.forgottenSince ? toDateTimeLocal(this.forgottenSince) : '');
  protected readonly finishTimeInvalid = computed(() => {
    if (!this.forgottenSince) {
      return false;
    }
    const finishedAt = fromDateTimeLocal(this.finishTime());
    return (
      finishedAt === null ||
      (this.session !== null && Date.parse(finishedAt) < Date.parse(this.session.startedAt)) ||
      Date.parse(finishedAt) > Date.now()
    );
  });
  // `finished` once the session is saved finished: only the routine is left to save.
  protected readonly state = signal<'ready' | 'saving' | 'finished'>('ready');
  protected readonly errorKind = signal<RequestErrorKind | 'conflict' | 'invalidRoutine' | null>(null);
  protected readonly invalidRow = computed(() =>
    this.rows().some((row) => row.kind === 'exercise' && row.chosen && isEmptyLadder(row.ladder)),
  );

  protected choose(index: number, chosen: boolean) {
    this.rows.update((rows) => rows.map((row, at) => (at === index ? { ...row, chosen } : row)));
  }

  protected change(index: number, change: Partial<ExerciseToSave>) {
    this.rows.update((rows) =>
      rows.map((row, at) => (at === index && row.kind === 'exercise' ? { ...row, ...change } : row)),
    );
  }

  protected addExercise() {
    this.dialogRef.close('addExercise');
  }

  protected async finish() {
    if (this.state() === 'saving' || this.finishTimeInvalid() || this.invalidRow()) {
      return;
    }
    this.state.set('saving');
    this.errorKind.set(null);
    if (!(await this.finishSession())) {
      this.state.set('ready');
      return;
    }
    this.state.set('finished');
    if (await this.saveIntoRoutine()) {
      this.dialogRef.close('finished');
    }
  }

  // After the routine's save failed: the session is finished either way.
  protected close() {
    this.dialogRef.close(this.state() === 'finished' ? 'finished' : undefined);
  }

  private async finishSession() {
    const finishedAt = this.forgottenSince ? fromDateTimeLocal(this.finishTime()) : new Date().toISOString();
    try {
      await this.liveSession.finish(finishedAt ?? new Date().toISOString());
      return true;
    } catch (error) {
      if (!(error instanceof SessionReloadedError)) {
        this.errorKind.set(requestErrorKind(error));
      } else if (this.liveSession.session()) {
        // Loaded again from the API: what this dialog shows is out of date, so it asks to look at it first.
        this.errorKind.set('conflict');
      } else {
        // Finished or discarded on another device: nothing is left to finish, and the page goes back home.
        this.dialogRef.close();
      }
      return false;
    }
  }

  private async saveIntoRoutine() {
    const chosen = this.rows().filter((row) => row.chosen);
    if (chosen.length === 0 || !this.session) {
      return true;
    }
    try {
      const routine = await this.routineApi.get(this.session.routineId);
      const saves = chosen.filter((row) => row.kind === 'exercise');
      const setChanges = chosen.filter((row) => row.kind === 'sets');
      await this.routineApi.update(routine.id, routineWithSaved(routine, saves, setChanges));
      return true;
    } catch (error) {
      // A 400: the routine can't take them (full, or an exercise archived since).
      const invalid = error instanceof HttpErrorResponse && error.status === HttpStatusCode.BadRequest;
      this.errorKind.set(invalid ? 'invalidRoutine' : requestErrorKind(error));
      return false;
    }
  }

  // `± 1 rep`, `± 5 s`: the progression of an exercise without a ladder.
  protected stepProgression(details: ExerciseResponse | undefined) {
    return details?.metrics === 'TIME'
      ? this.transloco.translate('routines.stepProgression', { step: formatSeconds(details.timeStepSeconds ?? 0) })
      : this.transloco.translate('routines.repProgression');
  }

  // The exercise's row; null when it has nothing to save into the routine.
  private rowOf(exercise: SessionExerciseResponse): SaveRow | SetChangeRow | null {
    const entry = exercise.routineEntryId ? this.liveSession.entries().get(exercise.routineEntryId) : undefined;
    const setChange = setChangeOf(exercise, entry?.sets);
    if (setChange) {
      const textKey = pluralKey('session.finish.setsInsteadOf', setChange.sets, this.languages.language());
      return { ...setChange, kind: 'sets', textKey, chosen: false };
    }
    if (!isNewToRoutine(exercise)) {
      return null;
    }
    const details = this.data.exercises.get(exercise.exerciseId);
    return {
      kind: 'exercise',
      exercise,
      details,
      replacedName: exercise.kind === 'SWAPPED' ? (entry?.exerciseName ?? null) : null,
      chosen: true,
      sets: Math.min(routineEntryRequestSetsMax, Math.max(1, exercise.sets.length)),
      restSeconds: entry?.restSeconds ?? routineEntryRequestRestSecondsDefault,
      ladder: details ? newLadderFor(details.metrics) : null,
    };
  }
}
