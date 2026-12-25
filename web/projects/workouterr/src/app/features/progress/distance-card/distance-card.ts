import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { type ChartPeriod, DistanceChartResponse, type DistancePointResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { isoDate, monthTitle, weekTitle } from '../../../core/utils/week';
import { formatKilometers } from '../../activities/activity-format';
import { ChartCard, type PointTexts } from '../../charts/chart-card/chart-card';
import { distanceScale } from '../../charts/chart-format';
import type { ChartLine } from '../../charts/chart-line';
import { usualFirstPeriod } from '../../charts/chart-periods';
import { barLook } from '../../charts/line-looks';
import { type DistanceChartName, distanceCharts } from './distance-lines';

const lineWidth = 2;
// Among the lines' IDs, which are sport types.
const totalId = 'total';

// The distances of the rides, or of the walks and runs (project scope, Progress), a line for each sport, on the shared
// `ChartCard`, and for the rides the total of them all as bars, from `GET /api/progress/distances/…`. A point is a whole week or month, and is named as one. The card
// isn't there for a user who never had a distance in any of its sports: it leaves no gap, as its host has no box.
@Component({
  host: { class: 'contents' },
  imports: [ChartCard, TranslocoDirective],
  selector: 'app-distance-card',
  templateUrl: './distance-card.html',
})
export class DistanceCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  // The week or month a point stands for.
  protected readonly titleOf = (date: string) => {
    const [day, today, language] = [Date.parse(date), this.today(), this.languages.language()];
    return this.isMonthly()
      ? (monthTitle(day, today, language) ?? this.transloco.translate<string>('progress.distances.thisMonth'))
      : (weekTitle(day, today, language) ?? this.transloco.translate<string>('progress.distances.thisWeek'));
  };
  protected readonly describePoint = (_sportType: string, { date, kilometers }: DistancePointResponse): PointTexts => ({
    value: formatKilometers(kilometers, {
      language: this.languages.language(),
      translate: (key, params) => this.transloco.translate(key, params),
    }),
    date: this.titleOf(date),
  });

  readonly chartName = input.required<DistanceChartName>();
  // As `localDay` gives it.
  readonly today = input.required<number>();

  protected readonly distanceChart = computed(() => distanceCharts[this.chartName()]);
  protected readonly period = signal<ChartPeriod>(usualFirstPeriod);
  protected readonly distances = httpResource(
    () => ({ url: this.distanceChart().url, params: { today: isoDate(this.today()), period: this.period() } }),
    { parse: DistanceChartResponse.parse },
  );
  // The lines last answered: a resource forgets its value when its request changes, and the old ones stay until the new
  // ones come.
  private readonly lastAnswer = linkedSignal<DistanceChartResponse | null, DistanceChartResponse | null>({
    source: () => (this.distances.hasValue() ? this.distances.value() : null),
    computation: (answer, previous) => answer ?? previous?.value ?? null,
  });
  // The API's word, not the period's: the old weeks stay on screen while months load.
  private readonly isMonthly = computed(() => this.lastAnswer()?.step === 'MONTH');
  protected readonly scale = computed(() => distanceScale(this.isMonthly() ? 'month' : 'week'));

  // The answer's lines that this build knows, in the order of the legend: the API may learn one after it.
  private readonly knownLines = computed(() =>
    this.distanceChart().lines.flatMap(({ sportType, look }) => {
      const line = this.lastAnswer()?.lines.find((answered) => answered.sportType === sportType);
      return line ? [{ sportType, look, points: line.points }] : [];
    }),
  );
  // Until the first answer there may be some, so the card keeps its place for them.
  protected readonly hasLines = computed(() => this.lastAnswer() === null || this.knownLines().length > 0);
  // Null without bars: on the chart of walks and runs, and from an API that doesn't have the totals yet.
  private readonly total = computed(() => {
    const nameKey = this.distanceChart().totalKey;
    const points = this.lastAnswer()?.totals;
    return nameKey && points ? { nameKey, points } : null;
  });
  protected readonly lines = computed((): ChartLine[] => {
    // Read for the language: the names follow a switch.
    this.languages.language();
    const total = this.total();
    const lines = this.knownLines().map(({ sportType, look }) => ({
      id: sportType,
      label: this.transloco.translate<string>(`sports.${sportType}`),
      width: lineWidth,
      ...look,
    }));
    return total
      ? [{ id: totalId, label: this.transloco.translate(total.nameKey), width: 0, isBars: true, ...barLook }, ...lines]
      : lines;
  });
  protected readonly chart = computed(() => {
    const total = this.total();
    return (
      this.lastAnswer() &&
      Object.fromEntries([
        ...(total ? [[totalId, total.points] as const] : []),
        ...this.knownLines().map(({ sportType, points }) => [sportType, points] as const),
      ])
    );
  });
}
