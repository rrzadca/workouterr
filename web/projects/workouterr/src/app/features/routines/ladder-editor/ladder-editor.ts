import { Component, computed, input, model, signal } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadFormInputText } from '@rrzadca/radinf-ui/form-inputs/form-input-text';
import {
  RoutineEntryRequest,
  routineEntryRequestRepLadderItemMax,
  routineEntryRequestRepLadderMax,
  routineEntryRequestTimeLadderItemMax,
  routineEntryRequestTimeLadderMax,
} from '@workouterr/api-client';
import { formatSeconds, parseSeconds, parseWholeNumber } from '../../../core/utils/format';
import type { LadderUnit } from '../ladder';

// Per unit: the request's own schema for the ladder (so the editor refuses what the API would), how a typed rung is
// read and how a rung is written, and the texts (keys under `routines.`, with their values).
const units = {
  reps: {
    ladderSchema: RoutineEntryRequest.shape.repLadder.unwrap().unwrap(),
    parse: parseWholeNumber,
    format: (reps: number) => String(reps),
    listKey: 'routines.ladder',
    addKey: 'routines.addRung',
    removeKey: 'routines.removeRung',
    invalidKey: 'routines.rungInvalid',
    limits: { maxReps: routineEntryRequestRepLadderItemMax, maxRungs: routineEntryRequestRepLadderMax },
  },
  seconds: {
    ladderSchema: RoutineEntryRequest.shape.timeLadder.unwrap().unwrap(),
    parse: parseSeconds,
    format: formatSeconds,
    listKey: 'routines.timeLadder',
    addKey: 'routines.addTimeRung',
    removeKey: 'routines.removeTimeRung',
    invalidKey: 'routines.timeRungInvalid',
    limits: { maxMinutes: routineEntryRequestTimeLadderItemMax / 60, maxRungs: routineEntryRequestTimeLadderMax },
  },
} satisfies Record<LadderUnit, unknown>;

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
  protected readonly texts = computed(() => units[this.unit()]);
  protected readonly full = computed(() => this.rungs().length >= this.texts().limits.maxRungs);
  protected readonly errorId = computed(() => `${this.inputId()}-error`);

  protected add() {
    const { parse, ladderSchema, invalidKey } = this.texts();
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
