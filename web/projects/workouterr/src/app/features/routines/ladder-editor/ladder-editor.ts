import { Component, computed, input, model, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import { type LadderUnit, ladderUnits } from '../ladder';

// A routine entry's ladder (project scope, Routines → Limits): 1 to 10 rungs, strictly ascending. A rep ladder's rungs
// are whole reps (1–100); a time ladder's are seconds (1 s – 1 h), typed as `45` or `1:30` and shown as `45 s` or
// `1:30`. A typed rung is added on Enter or when the field loses focus, in its place, so the ladder is always sorted;
// a rung already on it, or outside the limits, is refused with a message. The last rung can't be removed: a ladder
// needs one.
@Component({
  imports: [RadButton, RadFormInputText, TranslocoDirective],
  selector: 'app-ladder-editor',
  templateUrl: './ladder-editor.html',
  host: { class: 'flex flex-col gap-1' },
})
export class LadderEditor {
  readonly unit = input.required<LadderUnit>();
  readonly rungs = model.required<readonly number[]>();
  // Names the new-rung field; the error's id is built from it, so it must be unique on the page.
  readonly inputId = input.required<string>();

  protected readonly newRung = signal('');
  // The last refused rung's message (a key under `routines.`), cleared by the next try.
  protected readonly errorKey = signal<string | null>(null);
  // How the unit's rungs are checked, read and written, and its texts (`ladderUnits`).
  protected readonly unitRules = computed(() => ladderUnits[this.unit()]);
  protected readonly full = computed(() => this.rungs().length >= this.unitRules().limits.maxRungs);
  protected readonly errorId = computed(() => `${this.inputId()}-error`);

  protected add() {
    const { parse, ladderSchema, invalidKey } = this.unitRules();
    const text = this.newRung().trim();
    if (text === '') {
      this.errorKey.set(null);
      return;
    }
    const rung = parse(text);
    if (!ladderSchema.element.safeParse(rung).success) {
      this.errorKey.set(invalidKey);
      return;
    }
    if (this.rungs().includes(rung)) {
      this.errorKey.set('routines.rungDuplicate');
      return;
    }
    const ladder = [...this.rungs(), rung].sort((first, second) => first - second);
    if (!ladderSchema.safeParse(ladder).success) {
      this.errorKey.set('routines.ladderFull');
      return;
    }
    this.rungs.set(ladder);
    this.newRung.set('');
    this.errorKey.set(null);
  }

  // Enter would otherwise submit the form the editor is in.
  protected addOnEnter(event: Event) {
    event.preventDefault();
    this.add();
  }

  protected remove(rungToRemove: number) {
    this.rungs.update((rungs) => rungs.filter((rung) => rung !== rungToRemove));
  }
}
