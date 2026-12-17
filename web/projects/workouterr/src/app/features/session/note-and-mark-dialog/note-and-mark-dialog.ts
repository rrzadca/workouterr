import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormField } from '@rrzadca/radinf-ui/form-field';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadFormInputTextarea } from '@rrzadca/radinf-ui/form-inputs/form-input-textarea';
import { sessionExerciseRequestNoteMax, type ProgressionMark } from '@workouterr/api-client';
import { LiveSession } from '../services/live-session';
import { changeNote } from '../services/session-changes';

export interface NoteAndMarkDialogData {
  // The session exercise the note and mark belong to.
  readonly exerciseId: string;
}

// The `aria-describedby` target the page passes when it opens this dialog.
export const noteAndMarkDescriptionId = 'note-and-mark-description';

// Down, keep, up: the order the design shows them in (also the history editor's).
export const markOptions: readonly ProgressionMark[] = ['DECREASE', 'KEEP', 'INCREASE'];

// The note and mark of one exercise in the live session (project scope, Session tracking → the note and mark dialog):
// a free-text note and, for a routine entry's exercise, the mark for the next session (pre-selected until the user
// picks one). A swapped or extra exercise has no progression, so it gets the note only. Every change goes straight to
// the live session, which saves it, so closing (Done, Escape, the backdrop) never throws anything away. The exercise
// is read from the live session by ID, so the dialog shows what the session holds.
@Component({
  imports: [
    RadButton,
    RadDialogFooter,
    RadDialogTitle,
    RadFormField,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadFormInputTextarea,
    TranslocoDirective,
  ],
  selector: 'app-note-and-mark-dialog',
  templateUrl: './note-and-mark-dialog.html',
})
export class NoteAndMarkDialog {
  private readonly dialogRef = inject<RadDialogRef<void>>(RadDialogRef);
  private readonly liveSession = inject(LiveSession);

  private readonly data = inject<NoteAndMarkDialogData>(RAD_DIALOG_DATA);
  protected readonly descriptionId = noteAndMarkDescriptionId;
  protected readonly markOptions = markOptions;
  protected readonly noteMax = sessionExerciseRequestNoteMax;

  protected readonly exercise = computed(
    () => this.liveSession.session()?.exercises.find((exercise) => exercise.id === this.data.exerciseId) ?? null,
  );
  // Increase shown as pre-selected: every one of the routine's sets met the target.
  protected readonly markPreSelected = computed(
    () => !this.liveSession.chosenMarks().has(this.data.exerciseId) && this.exercise()?.mark === 'INCREASE',
  );

  protected changeNote(note: string) {
    this.liveSession.change((session) => changeNote(session, this.data.exerciseId, note));
  }

  protected chooseMark(mark: ProgressionMark | null) {
    if (mark) {
      this.liveSession.chooseMark(this.data.exerciseId, mark);
    }
  }

  protected close() {
    this.dialogRef.close();
  }
}
