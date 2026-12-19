import { Component, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { type RadDialog, RadDialogFooter, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { reloadPage } from '../../core/app-update/reload-page';

// The `aria-describedby` target passed when this dialog opens, so screen readers read the message after the title.
const descriptionId = 'new-version-description';

// The "new version" prompt, once the API has turned this build away (426). Its only way out is a reload: it opens with
// `disableClose`, so Escape and the backdrop do nothing.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-new-version-dialog',
  templateUrl: './new-version-dialog.html',
})
export class NewVersionDialog {
  private readonly reloadPage = inject(reloadPage);

  protected readonly descriptionId = descriptionId;

  protected readonly reloading = signal(false);

  // A reload loads the new build.
  protected reload() {
    this.reloading.set(true);
    this.reloadPage();
  }
}

// Opens the prompt as an alert that can't be closed.
export function openNewVersionDialog(dialog: RadDialog) {
  dialog.open(NewVersionDialog, {
    size: 'sm',
    role: 'alertdialog',
    ariaDescribedby: descriptionId,
    disableClose: true,
  });
}
