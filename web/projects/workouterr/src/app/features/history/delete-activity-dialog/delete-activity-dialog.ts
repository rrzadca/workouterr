import { Component, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import type { ActivityDetailsResponse } from '@workouterr/api-client';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { ActivityApi } from '../../activities/activity-api';

export interface DeleteActivityDialogData {
  readonly activity: Pick<ActivityDetailsResponse, 'id' | 'name'>;
  // The activity's date, as the page writes it.
  readonly date: string;
}

// The `aria-describedby` target the page passes when it opens this dialog.
export const deleteActivityDescriptionId = 'delete-activity-description';

// Asked before a stored activity is deleted (project scope, Strava → Activities in the history). Closes with true once it
// is, also when it was gone already. Unlike a session, an activity has no versions, so there is no conflict.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-delete-activity-dialog',
  templateUrl: './delete-activity-dialog.html',
})
export class DeleteActivityDialog {
  private readonly dialogRef = inject<RadDialogRef<boolean>>(RadDialogRef);
  private readonly activityApi = inject(ActivityApi);

  protected readonly data = inject<DeleteActivityDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = deleteActivityDescriptionId;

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
      await this.activityApi.delete(this.data.activity.id);
      this.dialogRef.close(true);
    } catch (error) {
      this.errorKind.set(requestErrorKind(error));
    } finally {
      this.deleting.set(false);
    }
  }
}
