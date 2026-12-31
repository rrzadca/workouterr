import { Component, DestroyRef, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';

const descriptionId = 'discard-changes-description';

// Asks whether to throw away an edit form's unsaved changes. Closes with true for "Discard"; "Keep editing", Escape
// and the backdrop close it with nothing, so the form stays open.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-discard-changes-dialog',
  templateUrl: './discard-changes-dialog.html',
})
export class DiscardChangesDialog {
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);

  protected readonly descriptionId = descriptionId;

  protected keepEditing() {
    this.dialogRef.close();
  }

  protected discard() {
    this.dialogRef.close(true);
  }
}

// For an edit form in a dialog: Cancel, Escape and the backdrop all go through the returned function, which closes the
// dialog at once when nothing changed and asks first when something did. Call it in the form's injection context (a
// field initializer); `hasChanges` is read only when the form is asked to close.
export function closeAskingAboutChanges(hasChanges: () => boolean) {
  const dialog = inject(RadDialog);
  const dialogRef = inject(RadDialogRef);
  const destroyRef = inject(DestroyRef);
  let question: RadDialogRef<boolean> | null = null;

  const requestClose = () => {
    if (!hasChanges()) {
      dialogRef.close();
      return;
    }
    // A second Escape while the question is open belongs to the question, not the form.
    if (question) {
      return;
    }
    question = dialog.open<boolean>(DiscardChangesDialog, {
      role: 'alertdialog',
      size: 'sm',
      ariaDescribedby: descriptionId,
    });
    question.closed.subscribe((discard) => {
      question = null;
      if (discard) {
        dialogRef.close();
      }
    });
  };

  // The dialog no longer closes itself on Escape or a backdrop click; both ask here instead.
  dialogRef.disableClose = true;
  const backdropClicks = dialogRef.backdropClick.subscribe(() => requestClose());
  const escapes = dialogRef.keydownEvents.subscribe((event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      requestClose();
    }
  });
  destroyRef.onDestroy(() => {
    backdropClicks.unsubscribe();
    escapes.unsubscribe();
    // A form closed by its page takes its question along.
    question?.close();
  });
  return requestClose;
}
