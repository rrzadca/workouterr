import { Component, computed, ElementRef, inject, input, output } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard } from '@rrzadca/radinf-ui/card';
import { BmiTile, type BmiView } from '../bmi-tile/bmi-tile';
import type { BodyEntryKind } from '../body-api';
import { LatestTileButton } from '../latest-tile-button/latest-tile-button';
import { entryKindOf, type LatestTile } from './latest-tile';

// The week's average, as the page writes it.
export interface WeekView {
  // Null on the current week, which the card calls "This week".
  readonly title: string | null;
  readonly average: string;
}

// The latest FTP result, as the page writes it.
export interface FtpView {
  readonly value: string;
  // Null without a weight up to the test's week.
  readonly wattsPerKilogram: string | null;
  readonly date: string;
}

// By the number of tiles. Whole class names, as Tailwind finds them by reading the file.
const columnClasses = ['grid-cols-1', 'grid-cols-1', 'grid-cols-2', 'grid-cols-3'];

// The top of the Measures page (project scope, Body measures): the latest FTP, the week's average weight and the BMI,
// with an Add button for each kind of entry. It only shows what it is given and says what was tapped; the FTP's and the
// weight's tiles open the list of their entries.
@Component({
  imports: [BmiTile, LatestTileButton, RadButton, RadCard, TranslocoDirective],
  selector: 'app-latest-card',
  templateUrl: './latest-card.html',
})
export class LatestCard {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  // Null before the first FTP result: then it has no tile, only its button.
  readonly ftp = input.required<FtpView | null>();
  // Null before the first weight.
  readonly week = input.required<WeekView | null>();
  // Null from an API that doesn't answer it: then it has no tile.
  readonly bmi = input.required<BmiView | null>();
  readonly addFtp = output();
  readonly addWeight = output();
  readonly addMeasures = output();
  readonly tileTapped = output<LatestTile>();

  // A column a tile.
  protected readonly columnsClass = computed(
    () => columnClasses[[this.ftp(), this.week(), this.bmi()].filter((tile) => tile !== null).length],
  );

  // Where the focus goes once a list closes: the tile that opened it, or the Add button of its kind when the tile is
  // gone.
  focusTile(tile: LatestTile) {
    const button = this.element.querySelector<HTMLElement>(`button[data-tile="${tile}"]`);
    if (button) {
      button.focus();
    } else {
      this.focusAddButton(entryKindOf(tile));
    }
  }

  private focusAddButton(kind: BodyEntryKind) {
    this.element.querySelector<HTMLElement>(`[data-add="${kind}"] button`)?.focus();
  }
}
