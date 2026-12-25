import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  type ChartPeriod,
  type FtpChartResponse,
  type FtpPointResponse,
  type FtpTrendEndResponse,
  GetFtpChartResponse,
} from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal } from '../../../core/utils/format';
import { formatIsoDate, isoDate } from '../../../core/utils/week';
import { ChartCard, type PointTexts } from '../../charts/chart-card/chart-card';
import { ftpScale } from '../../charts/chart-format';
import type { ChartLine, ChartTrend } from '../../charts/chart-line';
import { lineLooks, trendLook } from '../../charts/line-looks';
import { formatWattsPerKilogram } from '../measures-format';

const lineWidth = 2.5;

// A result whose date has a weighing: only these are on the chart.
type DrawnResult = FtpPointResponse & { readonly wattsPerKilogram: number };

function hasWattsPerKilogram(result: FtpPointResponse): result is DrawnResult {
  return result.wattsPerKilogram !== null;
}

// The FTP results over time (project scope, Body measures), one line in W/kg on the shared `ChartCard`, from
// `GET /api/body/ftp/chart`. A result without a weighing on its date has no W/kg and is left out. The page
// shows the card only once there is a result, so without one nothing is asked. "All" is this chart's alone, and picked at
// first: a few tests a year need longer than a year to make a line.
@Component({
  imports: [ChartCard, TranslocoDirective],
  selector: 'app-ftp-card',
  templateUrl: './ftp-card.html',
})
export class FtpCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  protected readonly scale = ftpScale;
  protected readonly periods: readonly ChartPeriod[] = ['ONE_YEAR', 'ALL'];

  // Both values as one text: the box and the table have one column for them.
  protected readonly describePoint = (_line: 'ftp', { date, watts, wattsPerKilogram }: DrawnResult): PointTexts => {
    const language = this.languages.language();
    const values = [
      this.transloco.translate<string>('measures.watts', { value: formatDecimal(watts, language) }),
      this.wattsPerKilogramText(wattsPerKilogram),
    ];
    return { value: values.join(' · '), date: formatIsoDate(date, this.today(), language) };
  };

  // As `localDay` gives it.
  readonly today = input.required<number>();
  // Another number after every change of the page's entries, a weight's too, which can change a W/kg: the card then
  // asks again.
  readonly revision = input.required<number>();

  protected readonly period = signal<ChartPeriod>('ALL');
  protected readonly results = httpResource(
    () => {
      this.revision();
      return { url: '/api/body/ftp/chart', params: { today: isoDate(this.today()), period: this.period() } };
    },
    { parse: GetFtpChartResponse.parse },
  );
  // The points last answered: a resource forgets its value when its request changes, and the old line stays until the
  // new one comes.
  private readonly lastAnswer = linkedSignal<FtpChartResponse | null, FtpChartResponse | null>({
    source: () => (this.results.hasValue() ? this.results.value() : null),
    computation: (answer, previous) => answer ?? previous?.value ?? null,
  });

  protected readonly lines = computed((): ChartLine<'ftp'>[] => {
    // Read for the language: the name follows a switch.
    this.languages.language();
    // The one look no line of the chart above has.
    return [{ id: 'ftp', label: this.transloco.translate('measures.ftp.title'), width: lineWidth, ...lineLooks.star }];
  });
  protected readonly chart = computed(() => {
    const answer = this.lastAnswer();
    return answer && { ftp: answer.points.filter(hasWattsPerKilogram) };
  });
  // Null without one, and from an older API, whose answer lacks the field.
  protected readonly trend = computed((): ChartTrend | null => {
    const trend = this.lastAnswer()?.trend;
    if (!trend) {
      return null;
    }
    const endOf = ({ date, wattsPerKilogram }: FtpTrendEndResponse) => ({ date, height: wattsPerKilogram });
    const [from, to] = [trend.from, trend.to].map((end) => this.wattsPerKilogramText(end.wattsPerKilogram));
    return {
      label: this.transloco.translate('charts.trend'),
      look: trendLook(lineLooks.star),
      from: endOf(trend.from),
      to: endOf(trend.to),
      sentence: this.transloco.translate('charts.trendSentence', { from, to }),
    };
  });
  // The period has results, but none that can be drawn.
  protected readonly lacksWeights = computed(() => {
    const results = this.lastAnswer()?.points ?? [];
    return results.length > 0 && !results.some(hasWattsPerKilogram);
  });

  private wattsPerKilogramText(wattsPerKilogram: number) {
    return this.transloco.translate<string>('measures.wattsPerKilogram', {
      value: formatWattsPerKilogram(wattsPerKilogram, this.languages.language()),
    });
  }
}
