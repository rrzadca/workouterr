import { Component, computed, inject, input, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { BodyChartPeriod, BodyChartPointResponse, BodyChartResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { mondayOf, weekTitle } from '../../../core/utils/week';
import { ChartCard, type PointTexts } from '../../charts/chart-card/chart-card';
import { weightScale } from '../../charts/chart-format';
import type { ChartLine, ChartTrend } from '../../charts/chart-line';
import { trendLook } from '../../charts/line-looks';
import { weightLine } from '../chart-lines';
import { formatAverage } from '../measures-format';

// The weight over time (project scope, Body measures): each week's average in kg, with its trend, on the shared
// `ChartCard`.
@Component({
  imports: [ChartCard, TranslocoDirective],
  selector: 'app-weight-chart-card',
  templateUrl: './weight-chart-card.html',
})
export class WeightChartCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly scale = weightScale;
  // With All: this chart has no select of years to reach what is older.
  protected readonly periods: readonly BodyChartPeriod[] = ['THREE_MONTHS', 'ONE_YEAR', 'ALL'];

  protected readonly describePoint = (_line: 'weight', { date, value }: BodyChartPointResponse): PointTexts => ({
    value: this.kilogramsText(value),
    date: this.weekOf(date),
  });

  // A point stands for its whole week, though it is dated on the Saturday: the box is headed by the week.
  protected readonly weekOf = (date: string) =>
    weekTitle(mondayOf(Date.parse(date)), this.today(), this.languages.language()) ??
    this.transloco.translate<string>('measures.weight.thisWeek');

  // As `ChartCard` takes them. The answer has the measures too, which are the other card's.
  readonly chart = input.required<BodyChartResponse | null>();
  readonly failed = input.required<boolean>();
  readonly loading = input.required<boolean>();
  // Whether a weight was ever added, in the period or not.
  readonly hasEntries = input.required<boolean>();
  readonly period = input.required<BodyChartPeriod>();
  // As `localDay` gives it.
  readonly today = input.required<number>();
  readonly periodPicked = output<BodyChartPeriod>();
  readonly retry = output();

  protected readonly points = computed(() => {
    const answer = this.chart();
    return answer && { weight: answer.weight };
  });
  protected readonly lines = computed((): ChartLine<'weight'>[] => {
    // Read for the language: the name follows a switch.
    this.languages.language();
    return [{ id: 'weight', label: this.transloco.translate('measures.weight.title'), ...weightLine }];
  });

  // Null without one, and from an older API, whose answer lacks the field.
  protected readonly trend = computed((): ChartTrend | null => {
    const trend = this.chart()?.weightTrend;
    if (!trend) {
      return null;
    }
    const endOf = ({ date, value }: BodyChartPointResponse) => ({ date, height: value });
    const [from, to] = [trend.from, trend.to].map(({ value }) => this.kilogramsText(value));
    return {
      label: this.transloco.translate('charts.trend'),
      look: trendLook(weightLine),
      from: endOf(trend.from),
      to: endOf(trend.to),
      sentence: this.transloco.translate('charts.trendSentence', { from, to }),
    };
  });

  private kilogramsText(weightKg: number) {
    return this.transloco.translate<string>('measures.kilograms', {
      value: formatAverage(weightKg, this.languages.language()),
    });
  }
}
