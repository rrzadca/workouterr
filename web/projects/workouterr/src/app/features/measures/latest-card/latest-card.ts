import { Component, ElementRef, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard } from '@rrzadca/radinf-ui/card';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { BodyEntryKind } from '../body-api';
import type { MeasureName } from '../measures-format';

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

export type LatestTile = 'weight' | MeasureName;

// The top of the Measures page (project scope, Body measures): the week's average weight and the last value of each
// measure, with both Add buttons. It only shows what it is given and says what was tapped; a tile with a value opens
// the list of its kind's entries.
@Component({
  imports: [RadButton, RadCard, RadIcon, TranslocoDirective],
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
    const kind: BodyEntryKind = tile === 'weight' ? 'weights' : 'measures';
    const target =
      this.element.querySelector<HTMLElement>(`button[data-tile="${tile}"]`) ??
      this.element.querySelector<HTMLElement>(`[data-add="${kind}"] button`);
    target?.focus();
  }
}
