import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { applyWhen, disabled, form, FormField, FormRoot, validateStandardSchema } from '@angular/forms/signals';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialog, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputCheckbox } from '@rrzadca/radinf-ui/form-inputs/form-input-checkbox';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadFormInputSwitch } from '@rrzadca/radinf-ui/form-inputs/form-input-switch';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { RadFormInputTextarea } from '@rrzadca/radinf-ui/form-inputs/form-input-textarea';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadToast } from '@rrzadca/radinf-ui/toast';
import {
  ExerciseInRoutinesProblem,
  ExerciseRequest,
  exerciseRequestDescriptionMax,
  exerciseRequestNameMax,
  exerciseRequestTimeStepSecondsMax,
  exerciseRequestWeightStepMax,
  exerciseRequestWeightStepMin,
  type ExerciseResponse,
  MuscleGroup,
  TrackedMetrics,
} from '@workouterr/api-client';
import { requestErrorKind } from '../../core/api/request-error';
import { closeAskingAboutChanges } from '../../layout/discard-changes-dialog/discard-changes-dialog';
import { formatDecimal, parseDecimal, parseWholeNumber } from '../../shared/utils/format';
import { sentAs, trim } from '../../shared/utils/sent-as';
import { ExerciseApi } from './exercise-api';
import {
  ExerciseInRoutinesDialog,
  type ExerciseInRoutinesDialogData,
  exerciseInRoutinesDescriptionId,
} from './exercise-in-routines-dialog';
import { StravaExercisePickerDialog, type StravaExercisePickerDialogData } from './strava-exercise-picker-dialog';
import { type StravaExerciseChoice, StravaExerciseTypes } from './strava-exercise-types';

// What the form edits: the request's fields, with the steps as the text typed into them, so "1,25" or a half-typed
// value stays as it is until it is sent. Both steps are kept while the metrics change, and only the one the metrics
// use is checked and sent.
interface ExerciseDraft {
  name: string;
  description: string;
  metrics: TrackedMetrics;
  weightStep: string;
  timeStepSeconds: string;
  perSide: boolean;
  muscleGroups: MuscleGroup[];
  stravaExerciseType: string | null;
}

// The request's own field schemas, applied to what will be sent: the texts trimmed (the API trims them too, and the
// limit counts the text as sent), the steps parsed.
const requestFields = ExerciseRequest.shape;
const NameText = sentAs(trim, requestFields.name);
const DescriptionText = sentAs(trim, requestFields.description);
const WeightStepText = sentAs(parseDecimal, requestFields.weightStep.unwrap().unwrap());
const TimeStepText = sentAs(parseWholeNumber, requestFields.timeStepSeconds.unwrap().unwrap());

// A new exercise starts as weight + reps, the most common kind, with the mockup's steps for a barbell and a plank.
const newExerciseDraft: ExerciseDraft = {
  name: '',
  description: '',
  metrics: 'WEIGHT_REPS',
  weightStep: '2.5',
  timeStepSeconds: '5',
  perSide: false,
  muscleGroups: [],
  stravaExerciseType: null,
};

export interface ExerciseEditorDialogData {
  // The exercise to edit, or null for a new one.
  readonly exercise: ExerciseResponse | null;
}

// The exercise form, in a dialog over the list: a new exercise, or the given one with archive or restore. The dialog
// closes with the exercise as the API answered a save, archive or restore; Cancel, Escape or the backdrop close it
// with nothing.
@Component({
  imports: [
    FormField,
    FormRoot,
    RadButton,
    RadDialogFooter,
    RadDialogTitle,
    RadFormField,
    RadFormInputCheckbox,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadFormInputSwitch,
    RadFormInputText,
    RadFormInputTextarea,
    RadIcon,
    TranslocoDirective,
  ],
  selector: 'app-exercise-editor-dialog',
  templateUrl: './exercise-editor-dialog.html',
})
export class ExerciseEditorDialog {
  private readonly dialog = inject(RadDialog);
  private readonly dialogRef = inject<RadDialogRef<ExerciseResponse>>(RadDialogRef);
  private readonly exerciseApi = inject(ExerciseApi);
  private readonly stravaExerciseTypes = inject(StravaExerciseTypes);
  private readonly toast = inject(RadToast);
  private readonly transloco = inject(TranslocoService);

  protected readonly exercise = inject<ExerciseEditorDialogData>(RAD_DIALOG_DATA).exercise;
  protected readonly metricOptions = TrackedMetrics.options;
  protected readonly muscleGroupOptions = MuscleGroup.options;
  // For the messages: the contract's limits, so the text never repeats a number.
  protected readonly limits = {
    nameMax: exerciseRequestNameMax,
    descriptionMax: exerciseRequestDescriptionMax,
    timeStepMax: exerciseRequestTimeStepSecondsMax,
  };

  // Whether a session holds the exercise, so its tracked metrics can't change.
  protected readonly metricsLocked = this.exercise?.isUsed === true;

  protected readonly draft = signal<ExerciseDraft>(draftFrom(this.exercise));
  protected readonly exerciseForm = form(
    this.draft,
    (draft) => {
      validateStandardSchema(draft.name, NameText);
      validateStandardSchema(draft.description, DescriptionText);
      validateStandardSchema(draft.muscleGroups, requestFields.muscleGroups);
      // Fixed once a session holds the exercise (project scope, Exercises): the API refuses the change.
      disabled(draft.metrics, () => this.metricsLocked);
      applyWhen(
        draft,
        ({ value }) => value().metrics === 'WEIGHT_REPS',
        (path) => {
          validateStandardSchema(path.weightStep, WeightStepText);
        },
      );
      applyWhen(
        draft,
        ({ value }) => value().metrics === 'TIME',
        (path) => {
          validateStandardSchema(path.timeStepSeconds, TimeStepText);
        },
      );
    },
    { submission: { action: () => this.save() } },
  );

  // One message per field, shown once the field is touched (submitting touches them all).
  protected readonly nameErrorKey = computed(() => {
    const name = this.exerciseForm.name();
    if (!name.touched() || !name.invalid()) {
      return null;
    }
    return name.value().trim() === '' ? 'exercises.nameRequired' : 'exercises.nameTooLong';
  });
  protected readonly descriptionErrorKey = computed(() =>
    shownError(this.exerciseForm.description(), 'exercises.descriptionTooLong'),
  );
  protected readonly weightStepErrorKey = computed(() =>
    shownError(this.exerciseForm.weightStep(), 'exercises.weightStepInvalid'),
  );
  protected readonly timeStepErrorKey = computed(() =>
    shownError(this.exerciseForm.timeStepSeconds(), 'exercises.timeStepInvalid'),
  );
  protected readonly muscleGroupsErrorKey = computed(() =>
    shownError(this.exerciseForm.muscleGroups(), 'exercises.muscleGroupsRequired'),
  );
  // The weight step's limits as the language writes them (0.01 or 0,01).
  protected readonly weightStepLimits = computed(() => {
    const language = this.transloco.getActiveLang();
    return {
      min: formatDecimal(exerciseRequestWeightStepMin, language),
      max: formatDecimal(exerciseRequestWeightStepMax, language),
    };
  });

  // The linked Strava exercise's label; the code until the list arrives (or for a type it no longer has).
  protected readonly stravaExerciseLabel = computed(() => {
    const type = this.draft().stravaExerciseType;
    return type === null ? null : (this.stravaExerciseTypes.find(type)?.type.label ?? type);
  });
  protected readonly stravaFamilies = this.stravaExerciseTypes.families;

  // The last request's own error (a key under `exercises.`), cleared by the next one.
  protected readonly requestErrorKey = signal<string | null>(null);
  protected readonly archiving = signal(false);

  // Any difference from the form as it opened is an unsaved change, so Cancel, Escape and the backdrop ask before
  // throwing it away.
  private readonly openedWith = JSON.stringify(this.draft());
  private readonly requestClose = closeAskingAboutChanges(() => JSON.stringify(this.draft()) !== this.openedWith);

  constructor() {
    this.stravaExerciseTypes.retryIfFailed();
  }

  // The chips' stand-in (checkboxes) isn't bound with [formField], so it touches the field itself.
  protected toggleMuscleGroup(group: MuscleGroup, checked: boolean) {
    this.exerciseForm.muscleGroups().markAsTouched();
    this.exerciseForm.muscleGroups().markAsDirty();
    this.draft.update((draft) => ({
      ...draft,
      muscleGroups: checked
        ? MuscleGroup.options.filter((option) => option === group || draft.muscleGroups.includes(option))
        : draft.muscleGroups.filter((option) => option !== group),
    }));
  }

  protected pickStravaExercise() {
    const families = this.stravaFamilies.hasValue() ? this.stravaFamilies.value() : null;
    if (!families) {
      return;
    }
    this.dialog
      .open<StravaExerciseChoice, StravaExercisePickerDialogData>(StravaExercisePickerDialog, {
        data: { families, selectedType: this.draft().stravaExerciseType },
      })
      .closed.subscribe((choice) => {
        if (choice) {
          this.linkStravaExercise(choice);
        }
      });
  }

  protected clearStravaExercise() {
    this.draft.update((draft) => ({ ...draft, stravaExerciseType: null }));
  }

  protected cancel() {
    this.requestClose();
  }

  protected async archive() {
    const exercise = this.exercise;
    if (!exercise) {
      return;
    }
    await this.runAction(async () => {
      try {
        this.dialogRef.close(await this.exerciseApi.archive(exercise.id));
        this.toast.show(this.transloco.translate('exercises.archived'), { variant: 'neutral' });
      } catch (error) {
        const routines = routinesBlockingArchive(error);
        if (!routines) {
          throw error;
        }
        this.dialog.open<void, ExerciseInRoutinesDialogData>(ExerciseInRoutinesDialog, {
          data: { exerciseName: exercise.name, routines },
          role: 'alertdialog',
          ariaDescribedby: exerciseInRoutinesDescriptionId,
        });
      }
    });
  }

  protected async restore() {
    const exercise = this.exercise;
    if (!exercise) {
      return;
    }
    await this.runAction(async () => {
      this.dialogRef.close(await this.exerciseApi.restore(exercise.id));
      this.toast.show(this.transloco.translate('exercises.restored'), { variant: 'success' });
    });
  }

  // On a new exercise, the type's defaults fill each field the user hasn't changed, or has left empty (project scope,
  // Strava → Exercise link): picking another type replaces what the previous pick filled, never what was typed.
  private linkStravaExercise({ family, type }: StravaExerciseChoice) {
    const fields = this.exerciseForm;
    const fill = !this.exercise;
    const fillName = fill && (!fields.name().dirty() || fields.name().value().trim() === '');
    const fillMetrics = fill && !fields.metrics().dirty();
    const fillMuscleGroups = fill && (!fields.muscleGroups().dirty() || fields.muscleGroups().value().length === 0);
    this.draft.update((draft) => ({
      ...draft,
      stravaExerciseType: type.type,
      name: fillName ? type.label : draft.name,
      metrics: fillMetrics ? family.metrics : draft.metrics,
      muscleGroups: fillMuscleGroups ? [...family.muscleGroups] : draft.muscleGroups,
    }));
  }

  // Runs only when the form is valid.
  private async save() {
    const exercise = this.exercise;
    const request = requestFrom(this.draft());
    this.requestErrorKey.set(null);
    try {
      const saved = exercise
        ? await this.exerciseApi.update(exercise.id, request)
        : await this.exerciseApi.create(request);
      this.dialogRef.close(saved);
      this.toast.show(this.transloco.translate('exercises.saved'), { variant: 'success' });
    } catch (error) {
      // Only a create answers 409 for the account's exercise limit.
      const limitReached = !exercise && isStatus(error, HttpStatusCode.Conflict);
      this.requestErrorKey.set(limitReached ? 'exercises.limitReached' : errorKey(error));
    }
    return undefined;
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

function draftFrom(exercise: ExerciseResponse | null): ExerciseDraft {
  if (!exercise) {
    return { ...newExerciseDraft, muscleGroups: [] };
  }
  return {
    name: exercise.name,
    description: exercise.description ?? '',
    metrics: exercise.metrics,
    // The steps of the other metrics stay at the defaults, ready if the metrics change.
    weightStep: exercise.weightStep === null ? newExerciseDraft.weightStep : String(exercise.weightStep),
    timeStepSeconds:
      exercise.timeStepSeconds === null ? newExerciseDraft.timeStepSeconds : String(exercise.timeStepSeconds),
    perSide: exercise.perSide,
    muscleGroups: [...exercise.muscleGroups],
    stravaExerciseType: exercise.stravaExerciseType ?? null,
  };
}

// What is sent: trimmed texts (an empty description is none), only the step the metrics use, and the Strava link
// (null clears it).
function requestFrom(draft: ExerciseDraft): ExerciseRequest {
  const description = draft.description.trim();
  return {
    name: draft.name.trim(),
    description: description === '' ? null : description,
    metrics: draft.metrics,
    weightStep: draft.metrics === 'WEIGHT_REPS' ? parseDecimal(draft.weightStep) : null,
    timeStepSeconds: draft.metrics === 'TIME' ? parseWholeNumber(draft.timeStepSeconds) : null,
    perSide: draft.perSide,
    muscleGroups: draft.muscleGroups,
    stravaExerciseType: draft.stravaExerciseType,
  };
}

function shownError(field: { touched(): boolean; invalid(): boolean }, key: string) {
  return field.touched() && field.invalid() ? key : null;
}

// The routines from the archive's 409, or null for any other failure.
function routinesBlockingArchive(error: unknown) {
  if (!isStatus(error, HttpStatusCode.Conflict)) {
    return null;
  }
  const problem = ExerciseInRoutinesProblem.safeParse(error.error);
  return problem.success ? problem.data.routines : null;
}

function isStatus(error: unknown, status: HttpStatusCode): error is HttpErrorResponse {
  return error instanceof HttpErrorResponse && error.status === status;
}

// A request's failure as a key under `exercises.`: the 404 every call on an exercise can answer, then the ones every
// request has. A 409 means something different per call, so the caller checks it first.
function errorKey(error: unknown) {
  if (isStatus(error, HttpStatusCode.NotFound)) {
    return 'exercises.notFound';
  }
  const kind = requestErrorKind(error);
  return kind ? `exercises.${kind}` : null;
}
