import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import type { RoutineReference } from '@workouterr/api-client';

export interface PlanWithArchivedRoutinesDialogData {
  readonly planName: string;
  readonly routines: readonly RoutineReference[];
}

// The `aria-describedby` target the editor passes when it opens this dialog.
export const planWithArchivedRoutinesDescriptionId = 'plan-with-archived-routines-description';

// Why a plan can't be restored: the API's 409 lists the routines in it that were archived since, which the owner
// restores or removes from the plan first (an active plan never holds an archived routine).
@Component({
  imports: [RadBadge, RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-plan-with-archived-routines-dialog',
  templateUrl: './plan-with-archived-routines-dialog.html',
})
export class PlanWithArchivedRoutinesDialog {
  private readonly dialogRef = inject(RadDialogRef);

  protected readonly data = inject<PlanWithArchivedRoutinesDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = planWithArchivedRoutinesDescriptionId;

  protected close() {
    this.dialogRef.close();
  }
}
