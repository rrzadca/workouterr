import { Component, computed, inject, input, output, signal } from '@angular/core';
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
import { type ChartLineName, chartLineNames, chartLines } from '../chart-lines';
import { ChangesChart } from '../changes-chart/changes-chart';
import { chartDates, formatChange, pointsAt } from '../changes-format';
import { formatAverage, formatEntryDate } from '../measures-format';

// The Measures page's chart (project scope, Body measures): the period's switch, the drawing (`ChangesChart`, loaded
// apart from the app), and under it one row per line with its value on the tapped date, the latest until a tap. The
// rows are the chart's legend too. Screen readers get a table of every point instead of the drawing.
@Component({
  imports: [
    ChangesChart,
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
  private readonly tappedDate = signal<string | null>(null);

  private readonly dates = computed(() => chartDates(this.chart() ?? emptyChart));
  // The tapped date, until the chart no longer has it (another period, an entry deleted).
  protected readonly markedDate = computed(() => this.dates().find((date) => date === this.tappedDate()) ?? null);
  protected readonly rows = computed(() => {
    const chart = this.chart();
    const date = this.markedDate() ?? this.dates().at(-1);
    return chart === null || date === undefined
      ? []
      : pointsAt(chart, date).map(({ name, point }) => ({
          name,
          label: this.labelOf(name),
          ...chartLines[name],
          point: point && this.pointView(name, point),
        }));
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
      this.periodPicked.emit(period);
    }
  }

  protected pickDate(date: string) {
    this.tappedDate.set(date);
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
