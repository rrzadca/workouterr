import { HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, type Signal, signal } from '@angular/core';
import { form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialog, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputSwitch } from '@rrzadca/radinf-ui/form-inputs/form-input-switch';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadFormInputTextarea } from '@rrzadca/radinf-ui/form-inputs/form-input-textarea';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadToast } from '@rrzadca/radinf-ui/toast';
import {
  type ExerciseResponse,
  type RoutineEntryResponse,
  RoutineEntryRequest,
  routineEntryRequestRestSecondsDefault,
  routineEntryRequestRestSecondsMax,
  routineEntryRequestRestSecondsMin,
  routineEntryRequestSetsMax,
  RoutineRequest,
  routineRequestDescriptionMax,
  routineRequestEntriesMax,
  routineRequestNameMax,
  RoutineInPlansProblem,
  type RoutineResponse,
  RoutineWithArchivedExercisesProblem,
} from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { conflictProblem, isStatus, requestErrorKind } from '../../../core/api/request-error';
import { openBlockingRecordsDialog } from '../../../layout/blocking-records-dialog/blocking-records-dialog';
import { closeAskingAboutChanges } from '../../../layout/discard-changes-dialog/discard-changes-dialog';
import { formatSeconds, parseSeconds } from '../../../core/utils/format';
import { sentAs, trim } from '../../../core/utils/sent-as';
import { exerciseStepLabel } from '../../exercises/exercise-labels';
import {
  ExercisePickerDialog,
  type ExercisePickerDialogData,
} from '../../exercises/exercise-picker-dialog/exercise-picker-dialog';
import { RoutineApi } from '../routine-api';
import {
  type Ladder,
  isEmptyLadder,
  ladderFields,
  ladderUnitOf,
  ladderUnits,
  newLadderFor,
  storedLadder,
  withRungs,
} from '../ladder';
import { LadderEditor } from '../ladder-editor/ladder-editor';
import { Stepper } from '../stepper/stepper';

// What the form edits: the name and description as typed, and the "Send to Strava" switch.
interface RoutineDraft {
  name: string;
  description: string;
  sendToStrava: boolean;
}

// One entry as the editor holds it. `id` is the stored entry's (null for one added here), so a save keeps its
// history; `key` tracks it in the list either way.
interface EntryDraft {
  readonly key: string;
  readonly id: string | null;
  readonly exerciseId: string;
  sets: number;
  restSeconds: number;
  // A WEIGHT + REPS exercise needs a rep ladder, a WEIGHT + TIME one a time ladder, any other none. Its unit is read
  // once from the exercise (for an exercise the page doesn't know, from what was stored); an entry whose exercise
  // changed to another ladder since its save starts with no rung.
  ladder: Ladder | null;
}

const requestFields = RoutineRequest.shape;
const NameText = sentAs(trim, requestFields.name);
const DescriptionText = sentAs(trim, requestFields.description);
const setsMin = RoutineEntryRequest.shape.sets.minValue ?? 1;

// A new entry: the mockup's 3 sets, the API's default rest and the ladder `newLadderFor` gives its exercise.
export const newEntrySets = 3;
export const restStepSeconds = 15;

export interface RoutineEditorDialogData {
  // The routine to edit, or null for a new one.
  readonly routine: RoutineResponse | null;
  // Every exercise of the account, archived ones included, by ID: an archived routine may hold archived exercises.
  readonly exercises: ReadonlyMap<string, ExerciseResponse>;
  // Whether the account has a Strava connection: "Send to Strava" is shown, and sent, only then. A signal, as the
  // answer may arrive with the editor already open.
  readonly stravaConnected: Signal<boolean>;
}

// The routine form, in a dialog over the list (project scope, Routines): name, description, "Send to Strava" and the
// entries in their order, each with its sets, rest time and progression. Archive or restore for a saved routine. The
// dialog closes with the routine as the API answered a save, archive or restore; Cancel, Escape or the backdrop close it
// with nothing.
@Component({
  imports: [
    FormField,
    FormRoot,
    RadBadge,
    RadButton,
    RadDialogFooter,
    RadDialogTitle,
    RadFormField,
    RadFormInputSwitch,
    RadFormInputText,
    RadFormInputTextarea,
    RadIcon,
    LadderEditor,
    Stepper,
    TranslocoDirective,
  ],
  selector: 'app-routine-editor-dialog',
  templateUrl: './routine-editor-dialog.html',
})
export class RoutineEditorDialog {
  private readonly dialog = inject(RadDialog);
  private readonly dialogRef = inject<RadDialogRef<RoutineResponse>>(RadDialogRef);
  private readonly routineApi = inject(RoutineApi);
  private readonly toast = inject(RadToast);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  private readonly data = inject<RoutineEditorDialogData>(RAD_DIALOG_DATA);
  protected readonly routine = this.data.routine;
  protected readonly stravaConnected = this.data.stravaConnected;
  private newEntryCount = 0;
  protected readonly limits = {
    nameMax: routineRequestNameMax,
    descriptionMax: routineRequestDescriptionMax,
    entriesMax: routineRequestEntriesMax,
    setsMin,
    setsMax: routineEntryRequestSetsMax,
    restMin: routineEntryRequestRestSecondsMin,
    restMax: routineEntryRequestRestSecondsMax,
    restStep: restStepSeconds,
  };
  protected readonly formatSeconds = formatSeconds;
  protected readonly parseSeconds = parseSeconds;
  protected readonly ladderUnits = ladderUnits;

  protected readonly draft = signal<RoutineDraft>({
    name: this.routine?.name ?? '',
    description: this.routine?.description ?? '',
    // On for a new routine, and for one from an API that doesn't have the field yet.
    sendToStrava: this.routine?.sendToStrava ?? true,
  });
  protected readonly routineForm = form(
    this.draft,
    (draft) => {
      validateStandardSchema(draft.name, NameText);
      validateStandardSchema(draft.description, DescriptionText);
    },
    { submission: { action: () => this.save() } },
  );
  protected readonly entries = signal<EntryDraft[]>(
    (this.routine?.entries ?? []).map((entry) => ({
      key: entry.id,
      id: entry.id,
      exerciseId: entry.exerciseId,
      sets: entry.sets,
      restSeconds: entry.restSeconds,
      ladder: this.ladderOf(entry),
    })),
  );
  protected readonly full = computed(() => this.entries().length >= routineRequestEntriesMax);
  // An entry that needs a ladder and has none: one whose exercise changed to WEIGHT + REPS or WEIGHT + TIME since it
  // was saved.
  protected readonly hasEntryWithoutLadder = computed(() =>
    this.entries().some((entry) => isEmptyLadder(entry.ladder)),
  );

  protected readonly nameErrorKey = computed(() => {
    const name = this.routineForm.name();
    if (!name.touched() || !name.invalid()) {
      return null;
    }
    return name.value().trim() === '' ? 'routines.nameRequired' : 'routines.nameTooLong';
  });
  protected readonly descriptionErrorKey = computed(() => {
    const description = this.routineForm.description();
    return description.touched() && description.invalid() ? 'routines.descriptionTooLong' : null;
  });

  // The last request's own error (a key under `routines.`), cleared by the next one.
  protected readonly requestErrorKey = signal<string | null>(null);
  protected readonly archiving = signal(false);

  // What a save would send now, against what it would have sent on opening: any difference is an unsaved change, so
  // Cancel, Escape and the backdrop ask before throwing it away (moving an entry back where it was is no change).
  private readonly openedWith = this.edited();
  private readonly requestClose = closeAskingAboutChanges(() => this.edited() !== this.openedWith);

  protected exercise(entry: EntryDraft) {
    return this.data.exercises.get(entry.exerciseId) ?? null;
  }

  // Under the entry's name: what it tracks, its step and "per side".
  protected exerciseSummary(exercise: ExerciseResponse) {
    return [
      this.transloco.translate(`exercises.metricsShort.${exercise.metrics}`),
      this.transloco.translate('routines.step', {
        step: exerciseStepLabel(exercise, this.transloco, this.languages.language()),
      }),
      ...(exercise.perSide ? [this.transloco.translate('exercises.perSideShort')] : []),
    ].join(' · ');
  }

  // A REPS or TIME entry's progression: one step up or down.
  protected stepProgression(exercise: ExerciseResponse | null) {
    return exercise?.metrics === 'TIME'
      ? this.transloco.translate('routines.stepProgression', { step: formatSeconds(exercise.timeStepSeconds ?? 0) })
      : this.transloco.translate('routines.repProgression');
  }

  protected addExercise() {
    const activeExercises = [...this.data.exercises.values()]
      .filter((exercise) => !exercise.isArchived)
      .sort((first, second) => first.name.localeCompare(second.name));
    this.dialog
      .open<ExerciseResponse, ExercisePickerDialogData>(ExercisePickerDialog, {
        data: {
          titleKey: 'routines.pickerTitle',
          subtitleKey: 'routines.pickerSubtitle',
          exercises: activeExercises,
        },
      })
      .closed.subscribe((exercise) => {
        if (!exercise) {
          return;
        }
        this.newEntryCount++;
        this.entries.update((entries) => [
          ...entries,
          {
            key: `new-${this.newEntryCount}`,
            id: null,
            exerciseId: exercise.id,
            sets: newEntrySets,
            restSeconds: routineEntryRequestRestSecondsDefault,
            ladder: newLadderFor(exercise.metrics),
          },
        ]);
      });
  }

  protected move(index: number, by: number) {
    this.entries.update((entries) => {
      const moved = [...entries];
      [moved[index], moved[index + by]] = [moved[index + by], moved[index]];
      return moved;
    });
  }

  protected remove(key: string) {
    this.entries.update((entries) => entries.filter((entry) => entry.key !== key));
  }

  protected change(key: string, changes: Partial<Pick<EntryDraft, 'sets' | 'restSeconds'>>) {
    this.entries.update((entries) => entries.map((entry) => (entry.key === key ? { ...entry, ...changes } : entry)));
  }

  protected changeRungs(key: string, rungs: readonly number[]) {
    this.entries.update((entries) =>
      entries.map((entry) =>
        entry.key === key && entry.ladder ? { ...entry, ladder: withRungs(entry.ladder, rungs) } : entry,
      ),
    );
  }

  protected cancel() {
    this.requestClose();
  }

  protected async archive() {
    const routine = this.routine;
    if (!routine) {
      return;
    }
    await this.runAction(async () => {
      try {
        this.dialogRef.close(await this.routineApi.archive(routine.id));
        this.toast.show(this.transloco.translate('routines.archived'), { variant: 'neutral' });
      } catch (error) {
        // The 409 lists the active plans it is in, which the owner removes it from first (project scope, Routines).
        const problem = conflictProblem(error, RoutineInPlansProblem);
        if (!problem) {
          throw error;
        }
        openBlockingRecordsDialog(this.dialog, {
          titleKey: 'routines.inPlansTitle',
          messageKey: 'routines.inPlansMessage',
          closeKey: 'routines.inPlansClose',
          name: routine.name,
          records: problem.plans,
        });
      }
    });
  }

  protected async restore() {
    const routine = this.routine;
    if (!routine) {
      return;
    }
    await this.runAction(async () => {
      try {
        this.dialogRef.close(await this.routineApi.restore(routine.id));
        this.toast.show(this.transloco.translate('routines.restored'), { variant: 'success' });
      } catch (error) {
        // The 409 lists the exercises in it archived since, which the owner restores or removes first.
        const problem = conflictProblem(error, RoutineWithArchivedExercisesProblem);
        if (!problem) {
          throw error;
        }
        openBlockingRecordsDialog(this.dialog, {
          titleKey: 'routines.archivedExercisesTitle',
          messageKey: 'routines.archivedExercisesMessage',
          closeKey: 'routines.archivedExercisesClose',
          name: routine.name,
          records: problem.exercises,
        });
      }
    });
  }

  // Runs only when the name and description are valid; the entries are checked here.
  private async save() {
    this.requestErrorKey.set(null);
    if (this.hasEntryWithoutLadder()) {
      this.requestErrorKey.set('routines.ladderMissing');
      return undefined;
    }
    const routine = this.routine;
    const request = this.request();
    try {
      const saved = routine ? await this.routineApi.update(routine.id, request) : await this.routineApi.create(request);
      this.dialogRef.close(saved);
      this.toast.show(this.transloco.translate('routines.saved'), { variant: 'success' });
    } catch (error) {
      // Only a create answers 409, for the account's routine limit.
      const limitReached = !routine && isStatus(error, HttpStatusCode.Conflict);
      this.requestErrorKey.set(limitReached ? 'routines.limitReached' : errorKey(error));
    }
    return undefined;
  }

  // Everything the editor holds, to compare. "Send to Strava" is always in it, unlike in the request: a connection that
  // arrives with the editor open adds the field to what is sent, and that is no change of the user's.
  private edited() {
    return JSON.stringify({ ...this.request(), sendToStrava: this.draft().sendToStrava });
  }

  // What is sent: trimmed texts (an empty description is none), the entries in their order, each with its ID when it
  // is a stored one, and only the ladder its exercise needs (sorted already). "Send to Strava" only while its switch is
  // shown: left out, the API keeps what is stored.
  private request(): RoutineRequest {
    const { name, description, sendToStrava } = this.draft();
    return {
      name: name.trim(),
      description: description.trim() === '' ? null : description.trim(),
      entries: this.entries().map((entry) => ({
        id: entry.id,
        exerciseId: entry.exerciseId,
        sets: entry.sets,
        restSeconds: entry.restSeconds,
        ...ladderFields(entry.ladder),
      })),
      ...(this.stravaConnected() ? { sendToStrava } : {}),
    };
  }

  // A stored entry's ladder, of the unit its exercise needs now (none of it yet when the exercise's metrics changed
  // since); for an exercise the page doesn't know, the ladder that was stored.
  private ladderOf(entry: RoutineEntryResponse): Ladder | null {
    const exercise = this.data.exercises.get(entry.exerciseId);
    return exercise ? storedLadder(entry, ladderUnitOf(exercise.metrics)) : storedLadder(entry);
  }

  // Archive and restore: one at a time, with the failure shown under the buttons.
  private async runAction(action: () => Promise<void>) {
    this.requestErrorKey.set(null);
    this.archiving.set(true);
    try {
      await action();
    } catch (error) {
      this.requestErrorKey.set(errorKey(error));
    } finally {
      this.archiving.set(false);
    }
  }
}

// A request's failure as a key under `routines.`: the 404 every call on a routine can answer, then the ones every
// request has. A 409 means something different per call, so the caller checks it first.
function errorKey(error: unknown) {
  if (isStatus(error, HttpStatusCode.NotFound)) {
    return 'routines.notFound';
  }
  const kind = requestErrorKind(error);
  return kind ? `routines.${kind}` : null;
}
