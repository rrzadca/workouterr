import { Component, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { AppUpdate } from '../../core/app-update/app-update';

// `required`: the API turned this build away (426) or the service worker can't serve it any more; `offered`: the
// service worker has downloaded a newer build, and the start page offers it.
export interface NewVersionDialogData {
  readonly reason: 'required' | 'offered';
}

// The `aria-describedby` target passed when this dialog opens, so screen readers read the message after the title.
export const newVersionDescriptionId = 'new-version-description';

// The "new version" prompt. Required, its only way out is a reload: `App` opens it with `disableClose`, so Escape and
// the backdrop do nothing. Offered, "Later" (Escape, the backdrop) keeps this build until the next load.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-new-version-dialog',
  templateUrl: './new-version-dialog.html',
})
export class NewVersionDialog {
  private readonly appUpdate = inject(AppUpdate);
  private readonly dialogRef = inject(RadDialogRef);

  protected readonly data = inject<NewVersionDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = newVersionDescriptionId;

  protected readonly reloading = signal(false);

  // A reload fetches the new build. Data not yet sent stays in browser storage.
  protected async reload() {
    this.reloading.set(true);
    await this.appUpdate.reload();
  }

  protected later() {
    this.dialogRef.close();
  }
}
