import { HttpStatusCode } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { isStatus, requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { LanguageService } from '../../../core/i18n/language';
import { pluralKey } from '../../../core/utils/plural';
import { BodyApi, type BodyEntryKind } from '../body-api';

// An FTP result deleted with a weight, and its watts as the page writes them.
export interface FtpResultView {
  readonly id: string;
  readonly watts: string;
}

export interface DeleteEntryDialogData {
  readonly kind: BodyEntryKind;
  readonly id: string;
  // The entry and its date, as the page writes them.
  readonly entry: string;
  readonly date: string;
  readonly ftpResults: readonly FtpResultView[];
}

// The `aria-describedby` target the page passes when it opens this dialog.
export const deleteEntryDescriptionId = 'delete-entry-description';

// Asked before a weight, an entry of measures or an FTP result is deleted; it names the FTP results that go with a weight.
// Closes with true once it is gone, here or already on another device.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-delete-entry-dialog',
  templateUrl: './delete-entry-dialog.html',
})
export class DeleteEntryDialog {
  private readonly bodyApi = inject(BodyApi);
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);
  private readonly languages = inject(LanguageService);

  protected readonly data = inject<DeleteEntryDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = deleteEntryDescriptionId;
  protected readonly description = {
    key:
      this.data.ftpResults.length === 0
        ? 'measures.deleteDialog.description'
        : pluralKey('measures.deleteDialog.withFtp', this.data.ftpResults.length, this.languages.language()),
    values: {
      entry: this.data.entry,
      date: this.data.date,
      ftp: this.data.ftpResults.map(({ watts }) => watts).join(', '),
    },
  };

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
      const { kind, id, ftpResults } = this.data;
      await this.bodyApi.delete(
        kind,
        id,
        ftpResults.map((result) => result.id),
      );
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
