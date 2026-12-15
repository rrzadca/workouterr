import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import type { PlanReference } from '@workouterr/api-client';

export interface RoutineInPlansDialogData {
  readonly routineName: string;
  readonly plans: readonly PlanReference[];
}

// The `aria-describedby` target the editor passes when it opens this dialog.
export const routineInPlansDescriptionId = 'routine-in-plans-description';

// Why a routine can't be archived: the API's 409 lists the active plans it is in, which the owner removes it from
// first (project scope, Routines).
@Component({
  imports: [RadBadge, RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-routine-in-plans-dialog',
  templateUrl: './routine-in-plans-dialog.html',
})
export class RoutineInPlansDialog {
  private readonly dialogRef = inject(RadDialogRef);

  protected readonly data = inject<RoutineInPlansDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = routineInPlansDescriptionId;

  protected close() {
    this.dialogRef.close();
  }
}
