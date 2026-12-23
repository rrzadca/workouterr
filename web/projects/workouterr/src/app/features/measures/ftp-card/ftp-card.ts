import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  type ChartPeriod,
  type FtpChartResponse,
  type FtpPointResponse,
  GetFtpChartResponse,
} from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatDecimal } from '../../../core/utils/format';
import { formatIsoDate, isoDate } from '../../../core/utils/week';
import { ChartCard, type PointTexts } from '../../charts/chart-card/chart-card';
import { ftpScale } from '../../charts/chart-format';
import type { ChartLine } from '../../charts/chart-line';
import { firstPeriod } from '../../charts/chart-periods';
import { lineLooks } from '../../charts/line-looks';
import { formatWattsPerKilogram } from '../measures-format';

const lineWidth = 2.5;

// The FTP results over time (project scope, Body measures), one line in watts on the shared `ChartCard`, from
// `GET /api/body/ftp/chart`. The page shows it only once there is a result, so without one nothing is asked. "All" is
// this chart's alone: a few tests a year need longer than a year to make a line.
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
  protected readonly describePoint = (
    _line: 'ftp',
    { date, watts, wattsPerKilogram }: FtpPointResponse,
  ): PointTexts => {
    const language = this.languages.language();
    const texts = [this.transloco.translate<string>('measures.watts', { value: formatDecimal(watts, language) })];
    if (wattsPerKilogram !== null) {
      texts.push(
        this.transloco.translate('measures.wattsPerKilogram', {
          value: formatWattsPerKilogram(wattsPerKilogram, language),
        }),
      );
    }
    return { value: texts.join(' · '), date: formatIsoDate(date, this.today(), language) };
  };

  // As `localDay` gives it.
  readonly today = input.required<number>();
  // Another number after every change of the page's entries, a weight's too, which can change a W/kg: the card then
  // asks again.
  readonly revision = input.required<number>();

  protected readonly period = signal(firstPeriod);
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
    return answer && { ftp: answer.points };
  });
}
