import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RAD_DIALOG_DATA, RadDialogRef } from '@rrzadca/radinf-ui/dialog';
import { RadFormInputCheckbox } from '@rrzadca/radinf-ui/form-inputs/form-input-checkbox';
import { type ExerciseResponse, MuscleGroup } from '@workouterr/api-client';
import { matchesSearch } from '../../../core/utils/search';
import { PickerDialogLayout, PickerRow } from '../picker-dialog-layout/picker-dialog-layout';

export interface ExercisePickerDialogData {
  // The title's and the subtitle's translation keys.
  readonly titleKey: string;
  readonly subtitleKey?: string;
  // The exercises to choose from: the active ones (an archived exercise is never picked).
  readonly exercises: readonly ExerciseResponse[];
  // The muscle groups ticked when it opens (a swap pre-selects the replaced exercise's groups).
  readonly muscleGroups?: readonly MuscleGroup[];
}

// Picks one exercise, filtered by name and muscle group like the library (project scope, Exercises → Muscle groups).
// Closes with the exercise tapped, or with nothing on Cancel, Escape or the backdrop.
@Component({
  imports: [PickerDialogLayout, PickerRow, RadBadge, RadFormInputCheckbox, TranslocoDirective],
  selector: 'app-exercise-picker-dialog',
  templateUrl: './exercise-picker-dialog.html',
})
export class ExercisePickerDialog {
  private readonly dialogRef = inject<RadDialogRef<ExerciseResponse>>(RadDialogRef);

  protected readonly data = inject<ExercisePickerDialogData>(RAD_DIALOG_DATA);
  protected readonly muscleGroupOptions = MuscleGroup.options;

  protected readonly search = signal('');
  protected readonly muscleGroupFilter = signal<readonly MuscleGroup[]>(this.data.muscleGroups ?? []);
  protected readonly shownExercises = computed(() => {
    const groups = this.muscleGroupFilter();
    return this.data.exercises.filter(
      (exercise) =>
        matchesSearch(exercise.name, this.search()) &&
        (groups.length === 0 || exercise.muscleGroups.some((group) => groups.includes(group))),
    );
  });

  protected toggleMuscleGroupFilter(group: MuscleGroup, checked: boolean) {
    this.muscleGroupFilter.update((groups) =>
      checked
        ? this.muscleGroupOptions.filter((option) => option === group || groups.includes(option))
        : groups.filter((option) => option !== group),
    );
  }

  protected pick(exercise: ExerciseResponse) {
    this.dialogRef.close(exercise);
  }
}
