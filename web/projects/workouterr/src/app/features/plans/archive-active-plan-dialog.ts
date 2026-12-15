import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';

export interface ArchiveActivePlanDialogData {
  readonly planName: string;
}

// The `aria-describedby` target the editor passes when it opens this dialog.
export const archiveActivePlanDescriptionId = 'archive-active-plan-description';

// Asked before the active plan is archived, which also clears the active plan (project scope, Training plans): the
// start page then suggests nothing until another plan is set. Closes with true to archive, with nothing to go back.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-archive-active-plan-dialog',
  templateUrl: './archive-active-plan-dialog.html',
})
export class ArchiveActivePlanDialog {
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);

  protected readonly data = inject<ArchiveActivePlanDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = archiveActivePlanDescriptionId;

  protected close(archive: boolean) {
    this.dialogRef.close(archive || undefined);
  }
}
