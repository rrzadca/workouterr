import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { BmiRange } from '@workouterr/api-client';

// The BMI as the page writes it, or which of the two values it needs is missing.
export type BmiView =
  // `week`: the weight's, null on the current one, as in `WeekView`.
  | { readonly state: 'value'; readonly value: string; readonly range: BmiRange; readonly week: string | null }
  | { readonly state: 'noHeight' | 'noWeight' };

// The BMI's tile of the Latest card, which looks like `LatestTileButton` but opens no list, as the BMI has no entries:
// with a value there is nothing to tap, and without a height it is a link to Settings. The range has the same neutral
// colour whichever it is.
@Component({
  host: { class: 'flex w-full' },
  imports: [RadIcon, RouterLink, TranslocoDirective],
  selector: 'app-bmi-tile',
  templateUrl: './bmi-tile.html',
})
export class BmiTile {
  readonly bmi = input.required<BmiView>();
}
