import { inject, Injectable, type OnDestroy } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { RadDialog, type RadDialogRef } from '@rrzadca/radinf-ui/dialog';
import { RadToast } from '@rrzadca/radinf-ui/toast';
import type { ActivityDetailsResponse, ExerciseResponse, SessionResponse } from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { activityDate } from '../activities/activity-format';
import {
  DeleteActivityDialog,
  deleteActivityDescriptionId,
  type DeleteActivityDialogData,
} from './delete-activity-dialog/delete-activity-dialog';
import {
  DeleteSessionDialog,
  deleteSessionDescriptionId,
  type DeleteSessionDialogData,
  type DeleteSessionResult,
} from './delete-session-dialog/delete-session-dialog';
import { sessionDate } from './history-format';
import {
  SessionEditorDialog,
  sessionEditorDescriptionId,
  type SessionEditorDialogData,
  type SessionEditorResult,
} from './session-editor-dialog/session-editor-dialog';

// What became of a session: the API holds this version now (this edit's, or another device's), or none.
export type SessionChange =
  { readonly kind: 'changed'; readonly session: SessionResponse } | { readonly kind: 'deleted' };

// Opens the editor or the delete question of a finished session, or the delete question of a stored activity, and says in a
// message what came of it. The caller is told only of a change, not of a cancelled dialog. Provided by the component that
// shows the entry: the dialog it opened closes with it.
@Injectable()
export class EntryChangesDialogs implements OnDestroy {
  private readonly dialog = inject(RadDialog);
  private readonly toast = inject(RadToast);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  private openDialog: Pick<RadDialogRef, 'close'> | null = null;

  ngOnDestroy() {
    this.openDialog?.close();
  }

  editSession(
    session: SessionResponse,
    exercises: ReadonlyMap<string, ExerciseResponse>,
    onChange: (change: SessionChange) => void,
  ) {
    const dialogRef = this.dialog.open<SessionEditorResult, SessionEditorDialogData>(SessionEditorDialog, {
      data: { session, exercises },
      size: 'lg',
      ariaDescribedby: sessionEditorDescriptionId,
    });
    this.openDialog = dialogRef;
    dialogRef.closed.subscribe((result) => {
      this.openDialog = null;
      if (result?.kind === 'saved') {
        this.showMessage('history.editor.saved', 'success');
        onChange({ kind: 'changed', session: result.session });
      } else if (result?.kind === 'other') {
        onChange({ kind: 'changed', session: result.session });
      } else if (result?.kind === 'deletedElsewhere') {
        this.showMessage('history.deletedElsewhere', 'warning');
        onChange({ kind: 'deleted' });
      }
    });
  }

  deleteSession(session: SessionResponse, onChange: (change: SessionChange) => void) {
    const dialogRef = this.dialog.open<DeleteSessionResult, DeleteSessionDialogData>(DeleteSessionDialog, {
      data: { session, date: sessionDate(session, this.languages.language(), { dateStyle: 'medium' }) },
      role: 'alertdialog',
      size: 'sm',
      ariaDescribedby: deleteSessionDescriptionId,
    });
    this.openDialog = dialogRef;
    dialogRef.closed.subscribe((result) => {
      this.openDialog = null;
      if (result?.kind === 'deleted') {
        this.showMessage('history.deleteDialog.deleted', 'neutral');
        onChange({ kind: 'deleted' });
      } else if (result?.kind === 'other') {
        this.showMessage('history.deleteDialog.errors.conflict', 'warning');
        onChange({ kind: 'changed', session: result.session });
      }
    });
  }

  deleteActivity(activity: ActivityDetailsResponse, onDeleted: () => void) {
    const dialogRef = this.dialog.open<boolean, DeleteActivityDialogData>(DeleteActivityDialog, {
      data: { activity, date: activityDate(activity, this.languages.language(), { dateStyle: 'medium' }) },
      role: 'alertdialog',
      size: 'sm',
      ariaDescribedby: deleteActivityDescriptionId,
    });
    this.openDialog = dialogRef;
    dialogRef.closed.subscribe((isDeleted) => {
      this.openDialog = null;
      if (isDeleted) {
        this.showMessage('activities.deleteDialog.deleted', 'neutral');
        onDeleted();
      }
    });
  }

  private showMessage(key: string, variant: 'success' | 'warning' | 'neutral') {
    this.toast.show(this.transloco.translate(key), { variant });
  }
}
