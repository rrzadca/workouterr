import { Component, computed, input, model, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import {
  RoutineEntryRequest,
  routineEntryRequestRepLadderItemMax,
  routineEntryRequestRepLadderMax,
} from '@workouterr/api-client';
import { parseWholeNumber } from '../../../core/utils/format';

// The request's own schemas for one rung and for the ladder, so the editor refuses what the API would.
const ladderSchema = RoutineEntryRequest.shape.repLadder.unwrap().unwrap();
const rungSchema = ladderSchema.element;

// A WEIGHT + REPS entry's rep ladder (project scope, Routines → Limits): 1 to 10 rungs, strictly ascending. A typed
// rung is added on Enter or when the field loses focus, in its place, so the ladder is always sorted; a rung already
// on it, or outside 1–100, is refused with a message. The last rung can't be removed: a ladder needs one.
@Component({
  imports: [RadButton, RadFormInputText, TranslocoDirective],
  selector: 'app-rep-ladder-editor',
  templateUrl: './rep-ladder-editor.html',
  host: { class: 'flex flex-col gap-1' },
})
export class RepLadderEditor {
  readonly rungs = model.required<readonly number[]>();
  // Names the new-rung field; the error's id is built from it, so it must be unique on the page.
  readonly inputId = input.required<string>();

  protected readonly limits = {
    maxReps: routineEntryRequestRepLadderItemMax,
    maxRungs: routineEntryRequestRepLadderMax,
  };

  protected readonly newRung = signal('');
  // The last refused rung's message (a key under `routines.`), cleared by the next try.
  protected readonly errorKey = signal<string | null>(null);
  protected readonly full = computed(() => this.rungs().length >= routineEntryRequestRepLadderMax);
  protected readonly errorId = computed(() => `${this.inputId()}-error`);

  protected add() {
    const text = this.newRung().trim();
    if (text === '') {
      this.errorKey.set(null);
      return;
    }
    const reps = parseWholeNumber(text);
    if (!rungSchema.safeParse(reps).success) {
      this.errorKey.set('routines.rungInvalid');
      return;
    }
    if (this.rungs().includes(reps)) {
      this.errorKey.set('routines.rungDuplicate');
      return;
    }
    const ladder = [...this.rungs(), reps].sort((first, second) => first - second);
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

  protected remove(reps: number) {
    this.rungs.update((rungs) => rungs.filter((rung) => rung !== reps));
  }
}
