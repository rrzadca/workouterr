import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { LanguageService } from '../../../core/i18n/language';
import { pluralKey } from '../../../core/utils/plural';

// The `aria-describedby` target the section passes when it opens this dialog.
export const deleteStravaArchiveDescriptionId = 'delete-strava-archive-description';

export interface DeleteStravaArchiveDialogData {
  activityCount: number;
}

// Asked before the imported activities are deleted, with how many. Closes with true for "Delete"; Cancel, Escape and
// the backdrop close it with nothing. The section deletes.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-delete-strava-archive-dialog',
  templateUrl: './delete-strava-archive-dialog.html',
})
export class DeleteStravaArchiveDialog {
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);
  private readonly data = inject<DeleteStravaArchiveDialogData>(RAD_DIALOG_DATA);
  private readonly languages = inject(LanguageService);

  protected readonly descriptionId = deleteStravaArchiveDescriptionId;

  // The description's key for the count, and the count as the language writes it ("1,031").
  protected readonly description = computed(() => {
    const language = this.languages.language();
    return {
      key: pluralKey('description', this.data.activityCount, language),
      count: new Intl.NumberFormat(language).format(this.data.activityCount),
    };
  });

  protected cancel() {
    this.dialogRef.close();
  }

  protected confirm() {
    this.dialogRef.close(true);
  }
}
