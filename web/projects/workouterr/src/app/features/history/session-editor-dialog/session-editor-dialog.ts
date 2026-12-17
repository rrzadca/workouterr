import { HttpStatusCode } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadFormInputTextarea } from '@rrzadca/radinf-ui/form-inputs/form-input-textarea';
import {
  sessionExerciseRequestNoteMax,
  type ExerciseResponse,
  type ProgressionMark,
  type SessionExerciseResponse,
  type SessionResponse,
} from '@workouterr/api-client';
import { isStatus, requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { closeAskingAboutChanges } from '../../../layout/discard-changes-dialog/discard-changes-dialog';
import { fromZonedDateTimeLocal, toZonedDateTimeLocal } from '../../../core/utils/zoned-time';
import { MetricSteppers } from '../../session/metric-steppers/metric-steppers';
import { markOptions } from '../../session/note-and-mark-dialog/note-and-mark-dialog';
import { SessionApi, sessionConflict } from '../../session/services/session-api';
import { targetOf, toSessionRequest, type SetValues } from '../../session/services/session-changes';
import { metricsOf } from '../history-format';

export interface SessionEditorDialogData {
  readonly session: SessionResponse;
  // Every exercise, archived ones too, for each one's metrics and steps.
  readonly exercises: ReadonlyMap<string, ExerciseResponse>;
}

// What the page does next: show the saved session, show the version another device saved instead, or drop a session
// another device deleted. Nothing when the dialog was closed without saving.
export type SessionEditorResult =
  { readonly kind: 'saved' | 'other'; readonly session: SessionResponse } | { readonly kind: 'deletedElsewhere' };

// The `aria-describedby` target the page passes when it opens this dialog.
export const sessionEditorDescriptionId = 'session-editor-description';

// Editing a past session (project scope, Session tracking → Session history): the logged sets' values, the targets,
// notes and marks, and the start and finish times, on the clock of the session's own time zone. What the session holds
// stays: exercises not done and sets not logged aren't shown, and go back as they were. Saved with the live session's
// PUT on the version the page loaded; a 409 offers to save over the other device's version or to show it instead.
@Component({
  imports: [
    MetricSteppers,
    RadButton,
    RadDialogFooter,
    RadDialogTitle,
    RadFormField,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadFormInputTextarea,
    TranslocoDirective,
  ],
  selector: 'app-session-editor-dialog',
  templateUrl: './session-editor-dialog.html',
})
export class SessionEditorDialog {
  private readonly dialogRef = inject<RadDialogRef<SessionEditorResult>>(RadDialogRef);
  private readonly sessionApi = inject(SessionApi);

  private readonly data = inject<SessionEditorDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = sessionEditorDescriptionId;
  protected readonly markOptions = markOptions;
  protected readonly noteMax = sessionExerciseRequestNoteMax;
  protected readonly timeZone = this.data.session.timeZone;
  private readonly openedStart = toZonedDateTimeLocal(this.data.session.startedAt, this.timeZone);
  private readonly openedFinish = toZonedDateTimeLocal(this.data.session.finishedAt ?? '', this.timeZone);
  // No later than now, on the session's clock.
  protected readonly latest = toZonedDateTimeLocal(new Date().toISOString(), this.timeZone);
  private readonly openedWith = JSON.stringify(toSessionRequest(this.data.session));
  protected readonly requestClose = closeAskingAboutChanges(() => this.hasChanges());

  protected readonly draft = signal<SessionResponse>(structuredClone(this.data.session));
  protected readonly startText = signal(this.openedStart);
  protected readonly finishText = signal(this.openedFinish);
  // A field left as it was keeps its moment to the microsecond; the field itself shows only minutes.
  private readonly startedAt = computed(() =>
    this.startText() === this.openedStart
      ? this.data.session.startedAt
      : fromZonedDateTimeLocal(this.startText(), this.timeZone),
  );
  private readonly finishedAt = computed(() =>
    this.finishText() === this.openedFinish
      ? this.data.session.finishedAt
      : fromZonedDateTimeLocal(this.finishText(), this.timeZone),
  );
  protected readonly timesInvalid = computed(() => {
    const startedAt = this.startedAt();
    const finishedAt = this.finishedAt();
    if (startedAt === null || finishedAt === null) {
      return true;
    }
    const now = Date.now();
    return Date.parse(finishedAt) < Date.parse(startedAt) || Date.parse(finishedAt) > now;
  });
  // The exercises that were done (the template shows only their logged sets), each with its metrics and steps.
  protected readonly exercises = computed(() =>
    this.draft()
      .exercises.filter((exercise) => exercise.sets.some((set) => set.loggedAt !== null))
      .map((exercise) => {
        const details = this.data.exercises.get(exercise.exerciseId);
        return {
          exercise,
          metrics: details?.metrics ?? metricsOf(exercise),
          weightStep: details?.weightStep ?? 1,
          timeStep: details?.timeStepSeconds ?? 1,
        };
      }),
  );
  protected readonly saving = signal(false);
  protected readonly errorKind = signal<RequestErrorKind | 'conflict' | 'invalid' | null>(null);
  // The version another device saved, while the 409 waits for an answer.
  protected readonly otherVersion = signal<SessionResponse | null>(null);

  private readonly request = computed(() =>
    toSessionRequest({
      ...this.draft(),
      startedAt: this.startedAt() ?? this.data.session.startedAt,
      finishedAt: this.finishedAt() ?? this.data.session.finishedAt,
    }),
  );
  protected targetValues(exercise: SessionExerciseResponse) {
    return targetOf(exercise);
  }

  protected changeTarget(exerciseId: string, values: SetValues) {
    this.changeExercise(exerciseId, () => ({
      targetWeight: values.weight,
      targetReps: values.reps,
      targetTimeSeconds: values.timeSeconds,
    }));
  }

  protected changeSet(exerciseId: string, setId: string, values: SetValues) {
    this.changeExercise(exerciseId, (exercise) => ({
      sets: exercise.sets.map((set) => (set.id === setId ? { ...set, ...values } : set)),
    }));
  }

  protected changeNote(exerciseId: string, note: string) {
    this.changeExercise(exerciseId, () => ({ note }));
  }

  // The radio group's value is untyped; only the marks are offered.
  protected changeMark(exerciseId: string, mark: unknown) {
    if (typeof mark === 'string' && markOptions.includes(mark as ProgressionMark)) {
      this.changeExercise(exerciseId, () => ({ mark: mark as ProgressionMark }));
    }
  }

  protected async save() {
    if (this.saving() || this.timesInvalid()) {
      return;
    }
    if (!this.hasChanges()) {
      this.dialogRef.close();
      return;
    }
    this.saving.set(true);
    this.errorKind.set(null);
    try {
      const saved = await this.sessionApi.save(this.data.session.id, this.request());
      this.dialogRef.close({ kind: 'saved', session: saved });
    } catch (error) {
      this.onSaveFailed(error);
    } finally {
      this.saving.set(false);
    }
  }

  // Keeps this device's edit: the same save, on top of the version the other device saved.
  protected saveMine() {
    const other = this.otherVersion();
    if (other) {
      this.draft.update((draft) => ({ ...draft, version: other.version }));
      this.otherVersion.set(null);
      void this.save();
    }
  }

  protected showOther() {
    const other = this.otherVersion();
    if (other) {
      this.dialogRef.close({ kind: 'other', session: other });
    }
  }

  private onSaveFailed(error: unknown) {
    const conflict = sessionConflict(error);
    if (conflict) {
      this.otherVersion.set(conflict.session);
      this.errorKind.set('conflict');
    } else if (isStatus(error, HttpStatusCode.NotFound)) {
      this.dialogRef.close({ kind: 'deletedElsewhere' });
    } else if (isStatus(error, HttpStatusCode.BadRequest)) {
      this.errorKind.set('invalid');
    } else {
      this.errorKind.set(requestErrorKind(error) ?? 'serverError');
    }
  }

  // Against what the dialog opened with, on the same version (a 409's version isn't a change). A time that can't be read
  // counts as one, so closing asks first.
  private hasChanges() {
    return (
      this.startedAt() === null ||
      this.finishedAt() === null ||
      JSON.stringify({ ...this.request(), version: this.data.session.version }) !== this.openedWith
    );
  }

  private changeExercise(
    exerciseId: string,
    change: (exercise: SessionExerciseResponse) => Partial<SessionExerciseResponse>,
  ) {
    this.draft.update((draft) => ({
      ...draft,
      exercises: draft.exercises.map((exercise) =>
        exercise.id === exerciseId ? { ...exercise, ...change(exercise) } : exercise,
      ),
    }));
  }
}
