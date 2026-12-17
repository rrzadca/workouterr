import { Component, inject, type Signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RestTimer } from '../services/rest-timer';

export interface RestEndDialogData {
  // The set to do next (`Set 2 · Bench press · 40 kg × 10`), or null once every set is logged.
  readonly nextSet: Signal<string | null>;
}

// The `aria-describedby` target the page passes when it opens this dialog.
export const restEndDescriptionId = 'rest-end-description';

// The cue at the end of a rest (project scope, Session tracking → Rest timer): a dialog over the session with the set
// to do next. "Next", Escape or a tap on the backdrop closes it.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, RadIcon, TranslocoDirective],
  selector: 'app-rest-end-dialog',
  templateUrl: './rest-end-dialog.html',
})
export class RestEndDialog {
  private readonly dialogRef = inject<RadDialogRef<void>>(RadDialogRef);
  protected readonly restTimer = inject(RestTimer);

  protected readonly data = inject<RestEndDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = restEndDescriptionId;

  protected close() {
    this.dialogRef.close();
  }
}
