import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DistanceChartResponse, type DistancePointResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { isoDate, monthTitle, weekTitle } from '../../../core/utils/week';
import { formatGroupedKilometers, formatKilometers } from '../../activities/activity-format';
import { ChartCard, type ChartTotal, type PointTexts } from '../../charts/chart-card/chart-card';
import { distanceScale } from '../../charts/chart-format';
import type { ChartLine } from '../../charts/chart-line';
import { barLook } from '../../charts/line-looks';
import { ChartChoice, lastAnswerOf } from '../chart-choice';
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
  private readonly valueFormat = computed(() => ({
    language: this.languages.language(),
    translate: (key: string, params: Record<string, unknown>) => this.transloco.translate<string>(key, params),
  }));
  protected readonly describePoint = (_sportType: string, { date, kilometers }: DistancePointResponse): PointTexts => ({
    value: formatKilometers(kilometers, this.valueFormat()),
    date: this.titleOf(date),
  });

  readonly chartName = input.required<DistanceChartName>();
  // As `localDay` gives it.
  readonly today = input.required<number>();
  // Those to pick from.
  readonly years = input<readonly number[]>([]);

  protected readonly distanceChart = computed(() => distanceCharts[this.chartName()]);
  protected readonly choice = new ChartChoice('ONE_YEAR');
  protected readonly distances = httpResource(
    () => ({ url: this.distanceChart().url, params: { today: isoDate(this.today()), ...this.choice.params() } }),
    { parse: DistanceChartResponse.parse },
  );
  private readonly lastAnswer = lastAnswerOf(this.distances, this.choice);
  // The year on screen, also while another loads; null for a period.
  protected readonly shownYear = computed(() => this.lastAnswer()?.year ?? null);
  // The API's word, not the choice's: the old weeks stay on screen while months load.
  private readonly isMonthly = computed(() => this.lastAnswer()?.answer.step === 'MONTH');
  protected readonly scale = computed(() => distanceScale(this.isMonthly() ? 'month' : 'week'));

  // The answer's lines that this build knows, in the order of the legend: the API may learn one after it.
  private readonly knownLines = computed(() =>
    this.distanceChart().lines.flatMap(({ sportType, look }) => {
      const line = this.lastAnswer()?.answer.lines.find((answered) => answered.sportType === sportType);
      return line ? [{ sportType, look, points: line.points }] : [];
    }),
  );
  // Until the first answer there may be some, so the card keeps its place for them.
  protected readonly hasLines = computed(() => this.lastAnswer() === null || this.knownLines().length > 0);
  // All rides in the days shown, in the header; its text is null in days without one, and from an API that doesn't have it
  // yet. No total at all on the chart of walks and runs. From the last answer, like the bars, so they change together.
  protected readonly distanceTotal = computed((): ChartTotal | null => {
    const nameKey = this.distanceChart().totalKey;
    if (nameKey === null) {
      return null;
    }
    const format = this.valueFormat();
    const kilometers = this.lastAnswer()?.answer.totalKilometers ?? null;
    return {
      label: format.translate(nameKey, {}),
      text: kilometers === null ? null : formatGroupedKilometers(kilometers, format),
    };
  });
  // Null without bars: on the chart of walks and runs, and from an API that doesn't have the totals yet.
  private readonly total = computed(() => {
    const nameKey = this.distanceChart().totalKey;
    const points = this.lastAnswer()?.answer.totals;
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
