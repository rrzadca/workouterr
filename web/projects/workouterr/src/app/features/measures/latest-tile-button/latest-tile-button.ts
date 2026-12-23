import { Component, input, output } from '@angular/core';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { LatestTile } from '../latest-card/latest-tile';

// A tile of the Latest card that opens a list: its name with a small arrow, and under it what the card puts in. The
// weight's is highlighted. A screen reader reads its name from its content.
@Component({
  host: { class: 'flex w-full' },
  imports: [RadIcon],
  selector: 'app-latest-tile-button',
  templateUrl: './latest-tile-button.html',
})
export class LatestTileButton {
  readonly tile = input.required<LatestTile>();
  readonly label = input.required<string>();
  readonly tapped = output();
}
