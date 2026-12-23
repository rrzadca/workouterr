import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard } from '@rrzadca/radinf-ui/card';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import type { BodyChartPeriod, BodyChartPointResponse, BodyChartResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal } from '../../../core/utils/format';
import { mondayOf, weekTitle } from '../../../core/utils/week';
import { reloadPage } from '../../../layout/new-version-dialog/reload-page';
import { type ChartLineName, chartLineNames } from '../chart-lines';
import { ChangesChart } from '../changes-chart/changes-chart';
import { chartDates, formatChange, pointsAt } from '../changes-format';
import { LineMarker } from '../line-marker/line-marker';
import { formatAverage, formatEntryDate } from '../measures-format';

// The Measures page's chart (project scope, Body measures): the period's switch, the drawing (`ChangesChart`, loaded
// apart from the app) and under it the legend. A tap marks the nearest date and opens a box there with the real values.
// Screen readers get a table of every point instead of the drawing and its box.
@Component({
  imports: [
    ChangesChart,
    LineMarker,
    RadButton,
    RadCard,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadSpinner,
    TranslocoDirective,
  ],
  selector: 'app-changes-card',
  templateUrl: './changes-card.html',
})
export class ChangesCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  protected readonly reloadPage = inject(reloadPage);

  protected readonly periods: readonly BodyChartPeriod[] = ['THREE_MONTHS', 'ONE_YEAR', 'ALL'];

  // The points last answered, which stay while another period's load; null until the first answer.
  readonly chart = input.required<BodyChartResponse | null>();
  readonly failed = input.required<boolean>();
  readonly loading = input.required<boolean>();
  // Whether anything was ever added, in the period or not.
  readonly hasEntries = input.required<boolean>();
  readonly period = input.required<BodyChartPeriod>();
  // As `localDay` gives it.
  readonly today = input.required<number>();
  readonly periodPicked = output<BodyChartPeriod>();
  readonly retry = output();

  protected readonly language = this.languages.language;
  protected readonly legend = computed(() => chartLineNames.map((name) => ({ name, label: this.labelOf(name) })));

  protected readonly dates = computed(() => chartDates(this.chart() ?? emptyChart));
  // The tapped date, until the chart no longer has it (an entry deleted); null for none.
  protected readonly markedDate = linkedSignal<string[], string | null>({
    source: this.dates,
    computation: (dates, previous) => dates.find((date) => date === previous?.value) ?? null,
  });
  // The box at the marked date: every line that has started by then, with its last value up to it.
  protected readonly box = computed(() => {
    const chart = this.chart();
    const markedDate = this.markedDate();
    return chart === null || markedDate === null
      ? null
      : {
          heading: formatEntryDate(markedDate, this.today(), this.language()),
          rows: pointsAt(chart, markedDate).flatMap(({ name, point }) => {
            if (point === null) {
              return [];
            }
            const { value, date, change } = this.pointView(name, point);
            // The heading is the date of a measure taken then; the weight's is its week.
            const ownDate = name === 'weight' || point.date !== markedDate ? date : null;
            return [{ name, label: this.labelOf(name), value, ownDate, change }];
          }),
        };
  });
  protected readonly tableRows = computed(() =>
    chartLineNames.flatMap((name) =>
      (this.chart() ?? emptyChart)[name].map((point) => ({
        key: `${name} ${point.date}`,
        label: this.labelOf(name),
        ...this.pointView(name, point),
      })),
    ),
  );

  protected pickPeriod(period: BodyChartPeriod | null) {
    if (period !== null) {
      this.markedDate.set(null);
      this.periodPicked.emit(period);
    }
  }

  // A tap on the marked date closes its box. While other points load, a tap does nothing: the old lines are still
  // there, and a box opened on them would stay open over the new period's.
  protected pickDate(date: string) {
    if (!this.loading()) {
      this.markedDate.update((markedDate) => (markedDate === date ? null : date));
    }
  }

  private labelOf(name: ChartLineName) {
    return this.transloco.translate(name === 'weight' ? 'measures.weight.title' : `measures.names.${name}`);
  }

  // A point's texts. The weight's stands for its whole week, so it has the week's title in place of a date.
  private pointView(name: ChartLineName, { date, value, changePercent }: BodyChartPointResponse) {
    const language = this.language();
    const change = formatChange(changePercent, language);
    return name === 'weight'
      ? {
          value: this.transloco.translate('measures.kilograms', { value: formatAverage(value, language) }),
          date:
            weekTitle(mondayOf(Date.parse(date)), this.today(), language) ??
            this.transloco.translate('measures.weight.thisWeek'),
          change,
        }
      : {
          value: this.transloco.translate('measures.centimetres', { value: formatDecimal(value, language) }),
          date: formatEntryDate(date, this.today(), language),
          change,
        };
  }
}

const emptyChart: BodyChartResponse = { weight: [], chest: [], arm: [], waist: [], leg: [] };
