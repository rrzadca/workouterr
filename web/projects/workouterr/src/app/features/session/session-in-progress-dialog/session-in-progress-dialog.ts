import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';

export interface SessionInProgressDialogData {
  readonly routineName: string;
  readonly logged: number;
  readonly total: number;
}

// What the dialog closes with: back to the session in progress (to finish it there), or discard it and start the new
// one. Escape and the backdrop close it with nothing: neither happens.
export type SessionInProgressChoice = 'resume' | 'discard';

// The `aria-describedby` target `SessionStarter` passes when it opens this dialog.
export const sessionInProgressDescriptionId = 'session-in-progress-description';

// Asked when a routine is started while another session is in progress (project scope, Session tracking: one session
// in progress, starting another asks to finish or discard it). docs/design/screens/StartScreen.jsx.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-session-in-progress-dialog',
  templateUrl: './session-in-progress-dialog.html',
})
export class SessionInProgressDialog {
  private readonly dialogRef = inject<RadDialogRef<SessionInProgressChoice>>(RadDialogRef);

  protected readonly data = inject<SessionInProgressDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = sessionInProgressDescriptionId;

  protected choose(choice: SessionInProgressChoice) {
    this.dialogRef.close(choice);
  }
}
