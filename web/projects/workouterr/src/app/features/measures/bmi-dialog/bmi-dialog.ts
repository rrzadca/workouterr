import { Component, inject } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RAD_DIALOG_DATA, RadDialogFooter, RadDialogRef, RadDialogTitle } from '@rrzadca/radinf-ui/dialog';
import type { BmiRange } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatAverage } from '../measures-format';
import { type BmiRangeNumbers, bmiRanges } from './bmi-ranges';

// The user's numbers as the page writes them. A plain object, not a signal: nothing changes inside the dialog, so it keeps
// what it opened with, whatever the page loads behind it.
export interface BmiDialogData {
  readonly value: string;
  readonly range: BmiRange;
  // The weight the BMI comes from, and its week, null on the current one, as in `WeekView`.
  readonly average: string;
  readonly week: string | null;
  // Null from an API older than task 105, which doesn't answer it.
  readonly normalWeight: NormalWeightView | null;
}

export interface NormalWeightView {
  readonly lightest: string;
  readonly heaviest: string;
  // To the nearest normal weight. The range says which way.
  readonly distance: string;
}

const distanceKeys: Record<BmiRange, string> = {
  UNDERWEIGHT: 'measures.bmi.distance.toGain',
  NORMAL_WEIGHT: 'measures.bmi.distance.none',
  OVERWEIGHT: 'measures.bmi.distance.toLose',
  OBESITY: 'measures.bmi.distance.toLose',
};

// What the BMI's tile opens (project scope, Body measures): the BMI, how far the normal range is, and the four ranges with
// the user's own marked, in the accent colour and in words, the same whichever it is.
@Component({
  imports: [RadButton, RadDialogFooter, RadDialogTitle, TranslocoDirective],
  selector: 'app-bmi-dialog',
  templateUrl: './bmi-dialog.html',
})
export class BmiDialog {
  private readonly dialogRef = inject(RadDialogRef);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly data = inject<BmiDialogData>(RAD_DIALOG_DATA);
  protected readonly distanceKey = distanceKeys[this.data.range];
  protected readonly ranges = bmiRanges.map((numbers) => ({
    range: numbers.range,
    numbers: this.writeNumbers(numbers),
    isOwn: numbers.range === this.data.range,
  }));

  protected close() {
    this.dialogRef.close();
  }

  private writeNumbers({ lowest, highest }: BmiRangeNumbers) {
    const format = (bmi: number) => formatAverage(bmi, this.languages.language());
    if (highest === null) {
      return this.transloco.translate('measures.bmi.numbers.orMore', { bmi: format(lowest!) });
    }
    if (lowest === null) {
      // The first BMI above it, one decimal on: "below 18.5".
      return this.transloco.translate('measures.bmi.numbers.below', { bmi: format(highest + 0.1) });
    }
    return this.transloco.translate('measures.bmi.numbers.between', {
      lowest: format(lowest),
      highest: format(highest),
    });
  }
}
