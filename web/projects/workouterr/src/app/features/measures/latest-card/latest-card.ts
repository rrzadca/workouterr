import { Component, ElementRef, inject, input, output } from '@angular/core';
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
  readonly count: string;
  // Null when the week before has no weight.
  readonly change: string | null;
}

// The last value of a measure, as the page writes it; nulls for one never taken.
export interface LastValueView {
  readonly name: MeasureName;
  readonly value: string | null;
  readonly date: string | null;
}

// The top of the Measures page (project scope, Body measures): the week's average weight and the last value of each
// measure, with both Add buttons. It only shows what it is given and says what was tapped; a tile with a value opens
// the list of its kind's entries.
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
  readonly addWeight = output();
  readonly addMeasures = output();
  readonly tileTapped = output<LatestTile>();

  // Where the focus goes once a list closes: the tile that opened it, or the Add button of its kind when the tile is
  // gone.
  focusTile(tile: LatestTile) {
    const target =
      this.element.querySelector<HTMLElement>(`button[data-tile="${tile}"]`) ??
      this.element.querySelector<HTMLElement>(`[data-add="${entryKindOf(tile)}"] button`);
    target?.focus();
  }
}
