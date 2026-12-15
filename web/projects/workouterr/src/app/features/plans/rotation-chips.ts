import { Component, input } from '@angular/core';
import { RadIcon } from '@rrzadca/radinf-ui/icon';

// One place of a plan's rotation, as the chips show it.
export interface RotationStep {
  readonly entryId: string;
  readonly routineName: string;
}

// A plan's rotation as a row of chips (docs/design/screens/StartScreen.jsx, RotationChips): each routine with its
// place, the next one highlighted, and a repeat sign at the end, since the last is followed by the first. `onDark` for
// the start page's navy card.
@Component({
  imports: [RadIcon],
  selector: 'app-rotation-chips',
  templateUrl: './rotation-chips.html',
})
export class RotationChips {
  readonly steps = input.required<readonly RotationStep[]>();
  readonly nextEntryId = input.required<string>();
  readonly onDark = input(false);
  readonly label = input.required<string>();
}
