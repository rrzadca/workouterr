import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadBadge } from '@rrzadca/radinf-ui/badge';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialog, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';

// A record the API named in a 409: an exercise, a routine or a plan.
export interface BlockingRecord {
  readonly id: string;
  readonly name: string;
}

export interface BlockingRecordsDialogData {
  // Translation keys: the title, the message (given `name`, the record the action was for) and the close button.
  readonly titleKey: string;
  readonly messageKey: string;
  readonly closeKey: string;
  // The record the owner tried to archive or restore.
  readonly name: string;
  // What stands in the way, as the API's 409 lists it.
  readonly records: readonly BlockingRecord[];
}

const descriptionId = 'blocking-records-description';

// Why an archive or restore was refused: the API's 409 lists the records that stand in the way (the active routines an
// exercise is in, the archived exercises a routine holds, …), which the owner deals with first. Closes with nothing.
@Component({
  imports: [RadBadge, RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-blocking-records-dialog',
  templateUrl: './blocking-records-dialog.html',
})
export class BlockingRecordsDialog {
  private readonly dialogRef = inject(RadDialogRef);

  protected readonly data = inject<BlockingRecordsDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = descriptionId;

  protected close() {
    this.dialogRef.close();
  }
}

// Opens the dialog as an alert, its message and list read after the title.
export function openBlockingRecordsDialog(dialog: RadDialog, data: BlockingRecordsDialogData) {
  dialog.open<void, BlockingRecordsDialogData>(BlockingRecordsDialog, {
    data,
    role: 'alertdialog',
    ariaDescribedby: descriptionId,
  });
}
