import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import type { ExerciseReference } from '@workouterr/api-client';

export interface RoutineWithArchivedExercisesDialogData {
  readonly routineName: string;
  readonly exercises: readonly ExerciseReference[];
}

// The `aria-describedby` target the editor passes when it opens this dialog.
export const routineWithArchivedExercisesDescriptionId = 'routine-with-archived-exercises-description';

// Why a routine can't be restored: the API's 409 lists the exercises in it that were archived since, which the owner
// restores or removes from the routine first (project scope, Routines).
@Component({
  imports: [RadBadge, RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-routine-with-archived-exercises-dialog',
  templateUrl: './routine-with-archived-exercises-dialog.html',
})
export class RoutineWithArchivedExercisesDialog {
  private readonly dialogRef = inject(RadDialogRef);

  protected readonly data = inject<RoutineWithArchivedExercisesDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = routineWithArchivedExercisesDescriptionId;

  protected close() {
    this.dialogRef.close();
  }
}
