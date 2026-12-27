import { Component, computed, inject, input, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { BodyChartPeriod, BodyChartPointResponse, BodyChartResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal } from '../../../core/utils/format';
import { formatIsoDate } from '../../../core/utils/week';
import { ChartCard, type PointTexts } from '../../charts/chart-card/chart-card';
import { measuresScale } from '../../charts/chart-format';
import type { ChartLine, ChartPoints } from '../../charts/chart-line';
import { measureLines } from '../chart-lines';
import { type MeasureName, measureNames } from '../measures-format';

// The four body measures over time (project scope, Body measures), in cm and without a trend, on the shared `ChartCard`.
@Component({
  imports: [ChartCard, TranslocoDirective],
  selector: 'app-measures-chart-card',
  templateUrl: './measures-chart-card.html',
})
export class MeasuresChartCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly scale = measuresScale;
  // With All: this chart has no select of years to reach what is older.
  protected readonly periods: readonly BodyChartPeriod[] = ['THREE_MONTHS', 'ONE_YEAR', 'ALL'];

  protected readonly describePoint = (_line: MeasureName, { date, value }: BodyChartPointResponse): PointTexts => {
    const language = this.languages.language();
    return {
      value: this.transloco.translate('measures.centimetres', { value: formatDecimal(value, language) }),
      date: formatIsoDate(date, this.today(), language),
    };
  };

  // As `ChartCard` takes them. The answer has the weight too, which is the other card's.
  readonly chart = input.required<BodyChartResponse | null>();
  readonly failed = input.required<boolean>();
  readonly loading = input.required<boolean>();
  // Whether a measure was ever added, in the period or not.
  readonly hasEntries = input.required<boolean>();
  readonly period = input.required<BodyChartPeriod>();
  // As `localDay` gives it.
  readonly today = input.required<number>();
  readonly periodPicked = output<BodyChartPeriod>();
  readonly retry = output();

  // The four lines alone: `ChartCard` takes every property for a line.
  protected readonly points = computed((): ChartPoints<MeasureName, BodyChartPointResponse> | null => {
    const answer = this.chart();
    return answer && { chest: answer.chest, arm: answer.arm, waist: answer.waist, leg: answer.leg };
  });
  protected readonly lines = computed((): ChartLine<MeasureName>[] => {
    // Read for the language: the names follow a switch.
    this.languages.language();
    return measureNames.map((name) => ({
      id: name,
      label: this.transloco.translate(`measures.names.${name}`),
      ...measureLines[name],
    }));
  });
}
