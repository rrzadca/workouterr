import { Component, input, output } from '@angular/core';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { LatestTile } from '../latest-card/latest-tile';

// A tile of the Latest card that opens a dialog: its name with a small arrow, the value and its date (for the
// weight and the BMI, the week). A screen reader reads its name from its content.
@Component({
  host: { class: 'flex w-full' },
  imports: [RadIcon],
  selector: 'app-latest-tile-button',
  templateUrl: './latest-tile-button.html',
})
export class LatestTileButton {
  readonly tile = input.required<LatestTile>();
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  // Under the value: a second one (the FTP's W/kg), or words (the BMI's range), which are in the text font and may wrap.
  readonly detail = input<string | null>(null);
  readonly detailKind = input<'number' | 'words'>('number');
  readonly date = input.required<string>();
  readonly tapped = output();
}
