import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { FitnessChartResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal } from '../../../core/utils/format';
import { pluralKey } from '../../../core/utils/plural';
import { formatIsoDate, isoDate } from '../../../core/utils/week';
import { ChartCard, type DayRow, type PointTexts } from '../../charts/chart-card/chart-card';
import { type LoadPoint, loadScale } from '../../charts/chart-format';
import type { ChartLine } from '../../charts/chart-line';
import { lineLooks, lineStrokes } from '../../charts/line-looks';
import { ChartChoice, lastAnswerOf } from '../chart-choice';

// In the order of the legend, each drawn over the one before it.
const lineDrawings = [
  { id: 'fitness', stroke: 'thick', look: lineLooks.square },
  { id: 'fatigue', stroke: 'thin', look: lineLooks.circle },
  { id: 'form', stroke: 'dashed', look: lineLooks.diamond },
] as const;
type LineName = (typeof lineDrawings)[number]['id'];

// The rows the box has room for under the three numbers, on a phone too.
const mostTrainingRows = 4;
const sunday = 0;

// Fitness, fatigue and form (project scope, Progress), a point a day, on the shared `ChartCard`, from
// `GET /api/progress/fitness`. A year of days has no room for markers, so the lines differ by their stroke. The box also
// names the day's sessions and activities with their loads. The card isn't there for a user without any load: it leaves no
// gap, as its host has no box.
@Component({
  host: { class: 'contents' },
  imports: [ChartCard, RouterLink, TranslocoDirective],
  selector: 'app-fitness-card',
  templateUrl: './fitness-card.html',
})
export class FitnessCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly scale = loadScale;
  protected readonly describePoint = (_lineId: LineName, { date, value }: LoadPoint): PointTexts => ({
    value: formatDecimal(value, this.languages.language()),
    date: formatIsoDate(date, this.today(), this.languages.language()),
  });
  // By start time, as the API gives them; the last row stands for all that don't fit.
  protected readonly describeDay = (date: string): DayRow[] => {
    const language = this.languages.language();
    const trainings = this.lastAnswer()?.answer.days.find((day) => day.date === date)?.trainings ?? [];
    const shown = trainings.length > mostTrainingRows ? trainings.slice(0, mostTrainingRows - 1) : trainings;
    const rows = shown.map(({ name, load }) => ({ text: name, value: formatDecimal(load, language) }));
    const rest = trainings.slice(shown.length);
    if (rest.length === 0) {
      return rows;
    }
    const restLoad = rest.reduce((sum, { load }) => sum + load, 0);
    const text = this.transloco.translate<string>(pluralKey('progress.fitness.more', rest.length, language), {
      count: rest.length,
    });
    return [...rows, { text, value: formatDecimal(restLoad, language) }];
  };
  // A row for each day of a year, three times, would be too many to listen to.
  protected readonly isInTable = (date: string) =>
    new Date(date).getUTCDay() === sunday || date === this.lastAnswer()?.answer.days.at(-1)?.date;

  // As `localDay` gives it.
  readonly today = input.required<number>();
  // Those to pick from.
  readonly years = input<readonly number[]>([]);

  protected readonly choice = new ChartChoice('THREE_MONTHS');
  protected readonly fitness = httpResource(
    () => ({ url: '/api/progress/fitness', params: { today: isoDate(this.today()), ...this.choice.params() } }),
    { parse: FitnessChartResponse.parse },
  );
  private readonly lastAnswer = lastAnswerOf(this.fitness, this.choice);
  // The year on screen, also while another loads; null for a period.
  protected readonly shownYear = computed(() => this.lastAnswer()?.year ?? null);
  // Until the first answer there may be some, so the card keeps its place for them. A period without a day means that there
  // never was a load; a year without one, only that there was none by then.
  protected readonly isShown = computed(() => this.shownYear() !== null || this.lastAnswer()?.answer.days.length !== 0);
  protected readonly needsRestingHeartRate = computed(() => this.lastAnswer()?.answer.hasRestingHeartRate === false);
  protected readonly lines = computed((): ChartLine<LineName>[] => {
    // Read for the language: the names follow a switch.
    this.languages.language();
    return lineDrawings.map(({ id, stroke, look }) => ({
      ...look,
      id,
      label: this.transloco.translate<string>(`progress.fitness.lines.${id}`),
      stroke,
      width: lineStrokes[stroke].width,
    }));
  });
  protected readonly chart = computed(() => {
    const days = this.lastAnswer()?.answer.days;
    const pointsOf = (line: LineName) => (days ?? []).map((day) => ({ date: day.date, value: day[line] }));
    return days ? { fitness: pointsOf('fitness'), fatigue: pointsOf('fatigue'), form: pointsOf('form') } : null;
  });
}
