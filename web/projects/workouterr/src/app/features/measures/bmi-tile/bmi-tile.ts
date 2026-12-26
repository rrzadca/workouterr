import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { BmiRange } from '@workouterr/api-client';
import { LatestTileButton } from '../latest-tile-button/latest-tile-button';

// The BMI as the page writes it, or which of the two values it needs is missing.
export type BmiView =
  // `week`: the weight's, null on the current one, as in `WeekView`.
  | { readonly state: 'value'; readonly value: string; readonly range: BmiRange; readonly week: string | null }
  | { readonly state: 'noHeight' | 'noWeight' };

// The BMI's tile of the Latest card. With a value it is a `LatestTileButton`, and the page opens the ranges; the range has
// the same neutral colour whichever it is. Without a height it is a link to Settings, and without a weight there is
// nothing to tap.
@Component({
  host: { class: 'flex w-full' },
  imports: [LatestTileButton, RadIcon, RouterLink, TranslocoDirective],
  selector: 'app-bmi-tile',
  templateUrl: './bmi-tile.html',
})
export class BmiTile {
  readonly bmi = input.required<BmiView>();
  readonly tapped = output();
}
