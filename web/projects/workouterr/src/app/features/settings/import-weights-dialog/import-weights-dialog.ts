import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';

// The `aria-describedby` target the card passes when it opens this dialog.
export const importWeightsDescriptionId = 'import-weights-description';

// Asked before Garmin's weights replace the app's on the same days, which can't be undone. Closes with true for "Import"; Cancel,
// Escape and the backdrop close it with nothing. The card imports.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-import-weights-dialog',
  templateUrl: './import-weights-dialog.html',
})
export class ImportWeightsDialog {
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);

  protected readonly descriptionId = importWeightsDescriptionId;

  protected cancel() {
    this.dialogRef.close();
  }

  protected confirm() {
    this.dialogRef.close(true);
  }
}
