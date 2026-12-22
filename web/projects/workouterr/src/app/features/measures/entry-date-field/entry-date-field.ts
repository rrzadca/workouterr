import { Component, computed, input, model, output } from '@angular/core';
import type { FormValueControl } from '@angular/forms/signals';
import { TranslocoDirective } from '@jsverse/transloco';
import { todayText } from './entry-date';

// The date in both "Add" dialogs, as a Signal Forms control (`[formField]`): the field gives it its value and state, and
// it shows its own error.
@Component({
  imports: [TranslocoDirective],
  selector: 'app-entry-date-field',
  templateUrl: './entry-date-field.html',
})
export class EntryDateField implements FormValueControl<string> {
  // The latest date the picker offers; a typed one is checked by the form (`EntryDateText`).
  protected readonly latest = todayText();

  readonly value = model('');
  readonly invalid = input(false);
  readonly touched = input(false);
  readonly touch = output();

  protected readonly showsError = computed(() => this.touched() && this.invalid());
}
