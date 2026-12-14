import { Component, Directive, inject, input, model } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';

// The frame of a dialog that picks one item from a searchable list: title, optional subtitle, search box, an optional
// filters slot (`[pickerFilters]`), the scrolling list (the projected content, its rows `button[appPickerRow]`) and a
// Cancel footer that closes the dialog with nothing. The dialog itself filters by `search` and closes with the pick.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, RadFormInputText, TranslocoDirective],
  selector: 'app-picker-dialog-layout',
  templateUrl: './picker-dialog-layout.html',
})
export class PickerDialogLayout {
  private readonly dialogRef = inject(RadDialogRef);

  // Translated texts.
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly searchLabel = input.required<string>();
  readonly listLabel = input.required<string>();
  readonly noMatches = input.required<string>();
  // True when the search and filters leave nothing to show: the list shows `noMatches` instead.
  readonly empty = input.required<boolean>();

  readonly search = model('');

  protected cancel() {
    this.dialogRef.close();
  }
}

// One tappable row of a picker's list.
@Directive({
  selector: 'button[appPickerRow]',
  host: {
    type: 'button',
    class:
      'flex min-h-control-sm w-full cursor-pointer items-center gap-2.5 border-b border-border-hairline px-3 py-2 text-left [transition:var(--transition-control)] hover:bg-surface-hover focus-visible:ring-3 focus-visible:ring-accent-ring focus-visible:outline-none focus-visible:ring-inset',
  },
})
export class PickerRow {}
