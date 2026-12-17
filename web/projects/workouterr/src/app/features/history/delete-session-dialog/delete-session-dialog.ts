import { Component, inject, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import type { SessionResponse } from '@workouterr/api-client';
import { requestErrorKind, type RequestErrorKind } from '../../../core/api/request-error';
import { SessionApi, sessionConflict } from '../../session/services/session-api';

export interface DeleteSessionDialogData {
  readonly session: SessionResponse;
  // The session's date, as the page writes it.
  readonly date: string;
}

// Deleted (here, or already gone), or the version another device saved since, which the page shows instead.
export type DeleteSessionResult =
  { readonly kind: 'deleted' } | { readonly kind: 'other'; readonly session: SessionResponse };

// The `aria-describedby` target the page passes when it opens this dialog.
export const deleteSessionDescriptionId = 'delete-session-description';

// Asked before a past session is deleted (docs/design/screens/HistoryScreen.jsx, the delete dialog). Deleting is the
// live session's DELETE on the version the page shows, so a session another device changed since is never deleted
// unseen: the 409 closes the dialog with that version, for the page to show.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-delete-session-dialog',
  templateUrl: './delete-session-dialog.html',
})
export class DeleteSessionDialog {
  private readonly dialogRef = inject<RadDialogRef<DeleteSessionResult>>(RadDialogRef);
  private readonly sessionApi = inject(SessionApi);

  protected readonly data = inject<DeleteSessionDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = deleteSessionDescriptionId;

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
      await this.sessionApi.discard(this.data.session.id, this.data.session.version);
      this.dialogRef.close({ kind: 'deleted' });
    } catch (error) {
      const conflict = sessionConflict(error);
      if (conflict) {
        this.dialogRef.close({ kind: 'other', session: conflict.session });
      } else {
        this.errorKind.set(requestErrorKind(error) ?? 'serverError');
      }
    } finally {
      this.deleting.set(false);
    }
  }
}
