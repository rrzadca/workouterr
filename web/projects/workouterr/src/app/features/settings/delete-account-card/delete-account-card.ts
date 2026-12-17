import { Component, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard, RadCardHeader } from '@rrzadca/radinf-ui/card';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { DeleteAccountDialog, deleteAccountDescriptionId } from '../delete-account-dialog/delete-account-dialog';

// Settings' "Delete account" card (`project-scope.md`, Accounts → Delete account): its button opens the dialog that
// asks for the password and deletes.
@Component({
  imports: [RadButton, RadCard, RadCardHeader, TranslocoDirective],
  selector: 'app-delete-account-card',
  templateUrl: './delete-account-card.html',
})
export class DeleteAccountCard {
  private readonly dialog = inject(RadDialog);

  protected openDelete() {
    this.dialog.open(DeleteAccountDialog, {
      role: 'alertdialog',
      size: 'sm',
      ariaDescribedby: deleteAccountDescriptionId,
    });
  }
}
