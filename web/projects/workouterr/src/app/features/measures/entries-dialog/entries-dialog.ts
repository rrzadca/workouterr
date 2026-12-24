import { afterRenderEffect, Component, type ElementRef, inject, type Signal, signal, viewChild } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialog, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import type { BodyEntryKind } from '../body-api';
import {
  DeleteEntryDialog,
  type DeleteEntryDialogData,
  type FtpResultView,
  deleteEntryDescriptionId,
} from '../delete-entry-dialog/delete-entry-dialog';

// An entry as the page writes it: its values apart, for the row, and as one text, for its Delete button and dialog.
export interface EntryView {
  readonly id: string;
  readonly parts: readonly string[];
  readonly entry: string;
  readonly date: string;
  // The FTP results that go with a weight, its date's only one; none for any other entry.
  readonly ftpResults: readonly FtpResultView[];
}

export interface EntriesDialogData {
  readonly kind: BodyEntryKind;
  // A signal, not a copy: the open list follows the page's next answer.
  readonly entries: Signal<readonly EntryView[]>;
  // An entry is gone, so the page has to ask the API again.
  readonly entryDeleted: () => void;
}

const titleKeys: Record<BodyEntryKind, string> = {
  weights: 'measures.weight.recent',
  measures: 'measures.body.recent',
  ftp: 'measures.ftp.recent',
};

// The last added weights, measures or FTP results, each with its Delete, which asks first in a dialog over this one.
// It stays open after a delete; the page closes it when no entry is left or the entries can't be loaded.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-entries-dialog',
  templateUrl: './entries-dialog.html',
})
export class EntriesDialog {
  private readonly dialog = inject(RadDialog);
  private readonly dialogRef = inject(RadDialogRef);

  protected readonly data = inject<EntriesDialogData>(RAD_DIALOG_DATA);
  protected readonly titleKey = titleKeys[this.data.kind];

  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly closedConfirmations = signal(0);

  constructor() {
    // A deleted row takes the focus with it, when it leaves or when its confirmation closes: the browser then leaves it
    // on <body>, behind the dialog.
    afterRenderEffect(() => {
      this.data.entries();
      this.closedConfirmations();
      if (document.activeElement === document.body) {
        this.list().nativeElement.focus();
      }
    });
  }

  protected close() {
    this.dialogRef.close();
  }

  protected delete({ id, entry, date, ftpResults }: EntryView) {
    this.dialog
      .open<boolean, DeleteEntryDialogData>(DeleteEntryDialog, {
        role: 'alertdialog',
        size: 'sm',
        ariaDescribedby: deleteEntryDescriptionId,
        data: { kind: this.data.kind, id, entry, date, ftpResults },
      })
      .closed.subscribe((deleted) => {
        this.closedConfirmations.update((count) => count + 1);
        if (deleted) {
          this.data.entryDeleted();
        }
      });
  }
}
