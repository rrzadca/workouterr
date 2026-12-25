import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { BikeYearsResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { isoDate } from '../../../core/utils/week';
import { formatKilometers } from '../../activities/activity-format';
import { ChartCard, type PointTexts } from '../../charts/chart-card/chart-card';
import { type DistancePoint, distanceScale } from '../../charts/chart-format';
import type { ChartLine } from '../../charts/chart-line';
import { barLook } from '../../charts/line-looks';

const totalId = 'total';

// The distance of all rides together in each calendar year (project scope, Progress), a bar a year on the shared
// `ChartCard`, from `GET /api/progress/distances/bike/years`: the whole history, so without a period switch. A year is a
// point on its January 1. The card isn't there for a user without a ride: it leaves no gap, as its host has no box.
@Component({
  host: { class: 'contents' },
  imports: [ChartCard, TranslocoDirective],
  selector: 'app-yearly-distance-card',
  templateUrl: './yearly-distance-card.html',
})
export class YearlyDistanceCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly scale = distanceScale('year');
  // The year a point stands for, the current one like any other.
  protected readonly titleOf = (date: string) => date.slice(0, 4);
  protected readonly describePoint = (_lineId: string, { date, kilometers }: DistancePoint): PointTexts => ({
    value: formatKilometers(kilometers, {
      language: this.languages.language(),
      translate: (key, params) => this.transloco.translate(key, params),
    }),
    date: this.titleOf(date),
  });

  // As `localDay` gives it.
  readonly today = input.required<number>();

  protected readonly years = httpResource(
    () => ({ url: '/api/progress/distances/bike/years', params: { today: isoDate(this.today()) } }),
    { parse: BikeYearsResponse.parse },
  );
  // The years last answered: a resource forgets its value when its request changes, and the old ones stay until those of
  // the new day come.
  private readonly lastAnswer = linkedSignal<BikeYearsResponse | null, BikeYearsResponse | null>({
    source: () => (this.years.hasValue() ? this.years.value() : null),
    computation: (answer, previous) => answer ?? previous?.value ?? null,
  });
  // Until the first answer there may be some, so the card keeps its place for them.
  protected readonly hasYears = computed(() => this.lastAnswer()?.years.length !== 0);
  protected readonly lines = computed((): ChartLine[] => {
    // Read for the language: the name follows a switch.
    this.languages.language();
    const label = this.transloco.translate<string>('progress.distances.allRides');
    return [{ id: totalId, label, width: 0, isBars: true, ...barLook }];
  });
  protected readonly chart = computed(() => {
    const answer = this.lastAnswer();
    return answer && { [totalId]: answer.years.map(({ year, kilometers }) => ({ date: `${year}-01-01`, kilometers })) };
  });
}
