import { Component, input, linkedSignal, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { addDecimals } from '../../shared/utils/decimal';
import { parseWholeNumber } from '../../shared/utils/format';

// A number with − and + buttons (docs/design/components/forms/Stepper.js): a whole number by default, or a weight
// (2 decimal places, its own `format` and `parse`). The value can also be typed: it is read when the field loses focus
// or on Enter, kept within min and max, and a value that can't be read puts the last one back. The buttons move by
// `step`, exactly (41.25 + 2.5 is 43.75), and stop at the limits. With no value yet (a live session's target without
// history) the field is empty, − is off and + starts from 0. The routine editor and the live session use it.
@Component({
  imports: [RadButton, RadFormInputText, TranslocoDirective],
  selector: 'app-stepper',
  templateUrl: './stepper.html',
  host: { class: 'inline-flex items-center gap-1' },
})
export class Stepper {
  readonly value = input.required<number | null>();
  readonly min = input.required<number>();
  readonly max = input.required<number>();
  readonly step = input(1);
  // Names the field (and, with it, the buttons) for screen readers.
  readonly label = input.required<string>();
  // How the value is written and read back (`1:30` for a rest time); whole numbers by default.
  readonly format = input<(value: number) => string>(String);
  readonly parse = input<(text: string) => number>(parseWholeNumber);
  // The iPad's keyboard: digits only, or digits with the language's decimal separator.
  readonly inputMode = input<'numeric' | 'decimal'>('numeric');
  readonly valueChange = output<number>();

  // What the field shows: the value, written, until someone types.
  protected readonly text = linkedSignal(() => this.written(this.value()));

  protected change(by: number) {
    this.setValue(addDecimals(this.value() ?? 0, by));
  }

  protected commit() {
    const typed = this.parse()(this.text());
    if (Number.isNaN(typed)) {
      this.text.set(this.written(this.value()));
      return;
    }
    this.setValue(typed);
  }

  // Enter would otherwise submit the form the stepper is in.
  protected commitOnEnter(event: Event) {
    event.preventDefault();
    this.commit();
  }

  private setValue(value: number) {
    const kept = Math.min(this.max(), Math.max(this.min(), value));
    this.valueChange.emit(kept);
    // Written again even when the value didn't change ("90" typed for 1:30, or a value past a limit).
    this.text.set(this.format()(kept));
  }

  private written(value: number | null) {
    return value === null ? '' : this.format()(value);
  }
}
