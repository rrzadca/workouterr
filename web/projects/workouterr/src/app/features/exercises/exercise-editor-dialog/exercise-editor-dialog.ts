import { HttpStatusCode } from '@angular/common/http';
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
import { tracksTime, tracksWeight } from '@workouterr/domain';
import * as zod from 'zod';
import { LanguageService } from '../../../core/i18n/language';
import { conflictProblem, isFieldRejected, isStatus, requestErrorKind } from '../../../core/api/request-error';
import { openBlockingRecordsDialog } from '../../../layout/blocking-records-dialog/blocking-records-dialog';
import { closeAskingAboutChanges } from '../../../layout/discard-changes-dialog/discard-changes-dialog';
import { formatDecimal, parseDecimal, parseWholeNumber } from '../../../core/utils/format';
import { sentAs, trim } from '../../../core/utils/sent-as';
import { ExerciseApi } from '../exercise-api';
import {
  StravaExercisePickerDialog,
  type StravaExercisePickerDialogData,
} from '../strava-exercise-picker-dialog/strava-exercise-picker-dialog';
import { type StravaExerciseChoice, StravaExerciseTypes } from '../strava-exercise-types';

// What the form edits: the request's fields, with the steps as the text typed into them, so "1,25" or a half-typed
// value stays as it is until it is sent. Both steps are kept while the metrics change, and only the ones the metrics
// use (WEIGHT + TIME uses both) are checked and sent.
interface ExerciseDraft {
  name: string;
  description: string;
  metrics: TrackedMetrics;
  weightStep: string;
  timeStepSeconds: string;
  perSide: boolean;
  muscleGroups: MuscleGroup[];
  stravaExerciseType: string | null;
  showInProgress: boolean;
}

// The request's own field schemas, applied to what will be sent: the texts trimmed (the API trims them too, and the
// limit counts the text as sent), the steps parsed.
const requestFields = ExerciseRequest.shape;
const NameText = sentAs(trim, requestFields.name);
const DescriptionText = sentAs(trim, requestFields.description);
const WeightStepText = sentAs(parseDecimal, requestFields.weightStep.unwrap().unwrap());
const TimeStepText = sentAs(parseWholeNumber, requestFields.timeStepSeconds.unwrap().unwrap());

// What the API adds to the refusal of one more exercise shown in progress: how many can be.
const ShownInProgressProblem = zod.object({ maxShownInProgress: zod.int() });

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
  showInProgress: false,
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
  private readonly languages = inject(LanguageService);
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
  protected readonly tracksWeight = tracksWeight;
  protected readonly tracksTime = tracksTime;
  protected readonly hasVolume = hasVolume;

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
        ({ value }) => tracksWeight(value().metrics),
        (path) => {
          validateStandardSchema(path.weightStep, WeightStepText);
        },
      );
      applyWhen(
        draft,
        ({ value }) => tracksTime(value().metrics),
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
    const language = this.languages.language();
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

  // The last request's own error (a key under `exercises.`, with what its text needs), cleared by the next one.
  protected readonly requestError = signal<{ key: string; params?: Record<string, number> } | null>(null);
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
        // The 409 lists the active routines it is in, which the owner removes it from first (project scope, Exercises).
        const problem = conflictProblem(error, ExerciseInRoutinesProblem);
        if (!problem) {
          throw error;
        }
        openBlockingRecordsDialog(this.dialog, {
          titleKey: 'exercises.inRoutinesTitle',
          messageKey: 'exercises.inRoutinesMessage',
          closeKey: 'exercises.inRoutinesClose',
          name: exercise.name,
          records: problem.routines,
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
    this.requestError.set(null);
    try {
      const saved = exercise
        ? await this.exerciseApi.update(exercise.id, request)
        : await this.exerciseApi.create(request);
      this.dialogRef.close(saved);
      this.toast.show(this.transloco.translate('exercises.saved'), { variant: 'success' });
    } catch (error) {
      const maxShown = maxShownInProgress(error);
      if (maxShown !== null) {
        this.requestError.set({ key: 'exercises.showInProgressLimit', params: { max: maxShown } });
      } else if (!exercise && isStatus(error, HttpStatusCode.Conflict)) {
        // Only a create answers 409 for the account's exercise limit.
        this.requestError.set({ key: 'exercises.limitReached' });
      } else {
        this.requestError.set(requestErrorOf(error));
      }
    }
    return undefined;
  }

  // Archive and restore: one at a time, with the failure shown under the buttons.
  private async runAction(action: () => Promise<void>) {
    this.requestError.set(null);
    this.archiving.set(true);
    try {
      await action();
    } catch (error) {
      this.requestError.set(requestErrorOf(error));
    } finally {
      this.archiving.set(false);
    }
  }
}

// Whether the exercise has a volume, which the Progress page's chart draws.
function hasVolume(metrics: TrackedMetrics) {
  return metrics === 'WEIGHT_REPS';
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
    showInProgress: exercise.showInProgress ?? false,
  };
}

// What is sent: trimmed texts (an empty description is none), only the steps the metrics use, the Strava link
// (null clears it), and whether it is shown in progress, off for metrics without a volume.
function requestFrom(draft: ExerciseDraft): ExerciseRequest {
  const description = draft.description.trim();
  return {
    name: draft.name.trim(),
    description: description === '' ? null : description,
    metrics: draft.metrics,
    weightStep: tracksWeight(draft.metrics) ? parseDecimal(draft.weightStep) : null,
    timeStepSeconds: tracksTime(draft.metrics) ? parseWholeNumber(draft.timeStepSeconds) : null,
    perSide: draft.perSide,
    muscleGroups: draft.muscleGroups,
    stravaExerciseType: draft.stravaExerciseType,
    showInProgress: hasVolume(draft.metrics) && draft.showInProgress,
  };
}

function shownError(field: { touched(): boolean; invalid(): boolean }, key: string) {
  return field.touched() && field.invalid() ? key : null;
}

// A request's failure as a key under `exercises.`: the 404 every call on an exercise can answer, then the ones every
// request has. A 409 means something different per call, so the caller checks it first.
function requestErrorOf(error: unknown) {
  if (isStatus(error, HttpStatusCode.NotFound)) {
    return { key: 'exercises.notFound' };
  }
  const kind = requestErrorKind(error);
  return kind ? { key: `exercises.${kind}` } : null;
}

// The limit a refused "Show in progress" went over, which the API sends with the refusal; null for any other failure.
function maxShownInProgress(error: unknown) {
  if (!isStatus(error, HttpStatusCode.BadRequest) || !isFieldRejected(error, 'showInProgress')) {
    return null;
  }
  const problem = ShownInProgressProblem.safeParse(error.error);
  return problem.success ? problem.data.maxShownInProgress : null;
}
