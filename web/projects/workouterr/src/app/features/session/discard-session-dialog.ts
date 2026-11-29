import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';

// The `aria-describedby` target the session page passes when it opens this dialog.
export const discardSessionDescriptionId = 'discard-session-description';

// Asked before the session in progress is thrown away (docs/design/screens/SessionScreen.jsx, the discard dialog).
// Closes with true to discard, with nothing to go back.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-discard-session-dialog',
  templateUrl: './discard-session-dialog.html',
})
export class DiscardSessionDialog {
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);

  protected readonly descriptionId = discardSessionDescriptionId;

  protected close(discard: boolean) {
    this.dialogRef.close(discard || undefined);
  }
}
