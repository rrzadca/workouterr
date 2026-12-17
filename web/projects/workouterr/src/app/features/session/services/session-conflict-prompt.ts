import { inject, Injectable } from '@angular/core';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { firstValueFrom } from 'rxjs';
import {
  type SessionConflictChoice,
  SessionConflictDialog,
  type SessionConflictDialogData,
  sessionConflictDescriptionId,
} from '../session-conflict-dialog/session-conflict-dialog';

// Asks the user about a session conflict, over whatever page is open: sync runs in the background, so a conflict can
// come up anywhere. One question at a time, in the order asked. Specs replace it to answer without a dialog.
@Injectable({ providedIn: 'root' })
export class SessionConflictPrompt {
  private readonly dialog = inject(RadDialog);

  private previous: Promise<unknown> = Promise.resolve();

  ask(data: SessionConflictDialogData): Promise<SessionConflictChoice> {
    const answer = this.previous.then(() => this.open(data));
    this.previous = answer.catch(() => undefined);
    return answer;
  }

  private async open(data: SessionConflictDialogData) {
    const dialogRef = this.dialog.open<SessionConflictChoice, SessionConflictDialogData>(SessionConflictDialog, {
      data,
      role: 'alertdialog',
      ariaDescribedby: sessionConflictDescriptionId,
      disableClose: true,
    });
    // `disableClose`: it only closes with a choice.
    return (await firstValueFrom(dialogRef.closed)) as SessionConflictChoice;
  }
}
