import { HttpStatusCode } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { isStatus, requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { BodyApi, type BodyEntryKind } from '../body-api';

export interface DeleteEntryDialogData {
  readonly kind: BodyEntryKind;
  readonly id: string;
  // The entry and its date, as the page writes them.
  readonly entry: string;
  readonly date: string;
}

// The `aria-describedby` target the page passes when it opens this dialog.
export const deleteEntryDescriptionId = 'delete-entry-description';

// Asked before a weight, an entry of measures or an FTP result is deleted. Closes with true once it is gone, here or already on
// another device.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-delete-entry-dialog',
  templateUrl: './delete-entry-dialog.html',
})
export class DeleteEntryDialog {
  private readonly bodyApi = inject(BodyApi);
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);

  protected readonly data = inject<DeleteEntryDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = deleteEntryDescriptionId;

  protected readonly deleting = signal(false);
  protected readonly errorKind = signal<RequestErrorKind | null>(null);

  protected cancel() {
    this.dialogRef.close();
  }

  protected async delete() {
    if (this.deleting()) {
      return;
    }
    this.deleting.set(true);
    this.errorKind.set(null);
    try {
      await this.bodyApi.delete(this.data.kind, this.data.id);
      this.dialogRef.close(true);
    } catch (error) {
      if (isStatus(error, HttpStatusCode.NotFound)) {
        this.dialogRef.close(true);
      } else {
        this.errorKind.set(requestErrorKind(error));
      }
    } finally {
      this.deleting.set(false);
    }
  }
}
