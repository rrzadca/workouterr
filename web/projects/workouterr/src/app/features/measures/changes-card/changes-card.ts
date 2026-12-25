import { Component, computed, ElementRef, inject, input, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import type { BodyChartPeriod, BodyChartPointResponse, BodyChartResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal } from '../../../core/utils/format';
import { formatIsoDate, mondayOf, weekTitle } from '../../../core/utils/week';
import { ChartCard, type PointTexts } from '../../charts/chart-card/chart-card';
import { changeScale } from '../../charts/chart-format';
import { type ChartLineName, chartLineNames, chartLines } from '../chart-lines';
import { formatAverage } from '../measures-format';

// The Measures page's chart (project scope, Body measures): the shared `ChartCard` with the five lines, in kg and cm, and
// a button that opens the last added measures, as they have no tile on the Latest card.
@Component({
  imports: [ChartCard, RadButton, TranslocoDirective],
  selector: 'app-changes-card',
  templateUrl: './changes-card.html',
})
export class ChangesCard {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly scale = changeScale;

  // The weight's point stands for its whole week, so it has the week's title in place of a date.
  protected readonly describePoint = (name: ChartLineName, { date, value }: BodyChartPointResponse): PointTexts => {
    const language = this.languages.language();
    return name === 'weight'
      ? {
          value: this.transloco.translate('measures.kilograms', { value: formatAverage(value, language) }),
          date:
            weekTitle(mondayOf(Date.parse(date)), this.today(), language) ??
            this.transloco.translate('measures.weight.thisWeek'),
          isAlwaysDated: true,
        }
      : {
          value: this.transloco.translate('measures.centimetres', { value: formatDecimal(value, language) }),
          date: formatIsoDate(date, this.today(), language),
        };
  };

  // As `ChartCard` takes them.
  readonly chart = input.required<BodyChartResponse | null>();
  readonly failed = input.required<boolean>();
  readonly loading = input.required<boolean>();
  // Whether anything was ever added, in the period or not.
  readonly hasEntries = input.required<boolean>();
  // Whether there are measures to list.
  readonly hasMeasures = input.required<boolean>();
  readonly period = input.required<BodyChartPeriod>();
  // As `localDay` gives it.
  readonly today = input.required<number>();
  readonly periodPicked = output<BodyChartPeriod>();
  readonly retry = output();
  readonly entriesTapped = output();

  protected readonly lines = computed(() => {
    // Read for the language: the names follow a switch.
    this.languages.language();
    return chartLineNames.map((name) => ({ id: name, label: this.labelOf(name), ...chartLines[name] }));
  });

  // Where the focus goes once the list closes. Says whether the button is there: it goes with the last entry.
  focusEntriesButton() {
    const button = this.element.querySelector<HTMLElement>('[data-entries] button');
    button?.focus();
    return button !== null;
  }

  private labelOf(name: ChartLineName) {
    return this.transloco.translate(name === 'weight' ? 'measures.weight.title' : `measures.names.${name}`);
  }
}
