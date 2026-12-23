import { Component, computed, ElementRef, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard } from '@rrzadca/radinf-ui/card';
import { LatestTileButton } from '../latest-tile-button/latest-tile-button';
import type { MeasureName } from '../measures-format';
import { entryKindOf, type LatestTile } from './latest-tile';

// The week's average, as the page writes it.
export interface WeekView {
  // Null on the current week, which the card calls "This week".
  readonly title: string | null;
  readonly average: string;
}

// The last value of a measure, as the page writes it; nulls for one never taken.
export interface LastValueView {
  readonly name: MeasureName;
  readonly value: string | null;
  readonly date: string | null;
}

// The latest FTP result, as the page writes it.
export interface FtpView {
  readonly value: string;
  // Null without a weight up to the test's week.
  readonly wattsPerKilogram: string | null;
  readonly date: string;
}

// The top of the Measures page (project scope, Body measures): the week's average weight, the last value of each
// measure and the latest FTP, with an Add button for each kind. It only shows what it is given and says what was
// tapped; a tile with a value opens the list of its kind's entries.
@Component({
  imports: [LatestTileButton, RadButton, RadCard, TranslocoDirective],
  selector: 'app-latest-card',
  templateUrl: './latest-card.html',
})
export class LatestCard {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  // Null before the first weight.
  readonly week = input.required<WeekView | null>();
  // Empty before the first measures.
  readonly lastValues = input.required<readonly LastValueView[]>();
  // Null before the first FTP result: then it has no tile, only its button.
  readonly ftp = input.required<FtpView | null>();
  readonly addWeight = output();
  readonly addMeasures = output();
  readonly addFtp = output();
  readonly tileTapped = output<LatestTile>();

  // A column a tile. Whole class names, as Tailwind finds them by reading the file.
  protected readonly columnsClass = computed(() => {
    if (this.ftp()) {
      return this.week() ? 'grid-cols-6 portrait:grid-cols-3' : 'grid-cols-5 portrait:grid-cols-3';
    }
    return this.week() ? 'grid-cols-5' : 'grid-cols-4';
  });
  // The sentence in the place of the four measures.
  protected readonly noMeasuresClass = computed(() => {
    if (!this.week()) {
      return 'col-span-full';
    }
    return this.ftp() ? 'col-span-4 portrait:col-span-2' : 'col-span-4';
  });

  // Where the focus goes once a list closes: the tile that opened it, or the Add button of its kind when the tile is
  // gone.
  focusTile(tile: LatestTile) {
    const target =
      this.element.querySelector<HTMLElement>(`button[data-tile="${tile}"]`) ??
      this.element.querySelector<HTMLElement>(`[data-add="${entryKindOf(tile)}"] button`);
    target?.focus();
  }
}
