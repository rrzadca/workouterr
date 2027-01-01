import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard } from '@rrzadca/radinf-ui/card';
import { RadFormInputRadio, RadFormInputRadioGroup } from '@rrzadca/radinf-ui/form-inputs/form-input-radio';
import { RadFormInputSelect } from '@rrzadca/radinf-ui/form-inputs/form-input-select';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import type { ChartPeriod } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatIsoDate } from '../../../core/utils/week';
import { reloadPage } from '../../../layout/new-version-dialog/reload-page';
import type { ChartLine, ChartPoint, ChartPoints, ChartScale, ChartTrends } from '../chart-line';
import { LinesChart } from '../lines-chart/lines-chart';
import { chartDates, pointsAt, trendsOf } from '../chart-format';
import { usualPeriods } from '../chart-periods';
import { LineMarker } from '../line-marker/line-marker';

// A page's own words on its card, already translated.
export interface ChartTexts {
  readonly title: string;
  readonly subtitle: string;
  // The heading of the lines' names in the screen readers' table.
  readonly lineColumn: string;
  // What stands in place of the drawing when the period or year has no point; else a general sentence.
  readonly emptyPeriod?: string;
  // The heading of the values in that table; else "Value".
  readonly valueColumn?: string;
  // The heading of the points' `detail` there, for a page that gives them one; without it the table has no such column.
  readonly detailColumn?: string;
  // The caption of the screen readers' table, when it doesn't have every point (`isInTable`).
  readonly table?: string;
}

// A number for all the dates shown together, in the card's header, already written.
export interface ChartTotal {
  readonly label: string;
  // Null when there is none now, as in a year without a ride: its place stays, so the switch doesn't move.
  readonly text: string | null;
}

// A select that stands first in the header, for what the chart shows. The page filters its lines; the card only tells what
// was picked.
export interface ChartFilter {
  // Of the select, for screen readers.
  readonly label: string;
  // The one for everything has the value null.
  readonly options: readonly { readonly value: string | null; readonly label: string }[];
  readonly value: string | null;
}

// One more row of the box, under those of the lines.
export interface DayRow {
  readonly text: string;
  readonly value: string;
}

// A point as the page writes it.
export interface PointTexts {
  readonly value: string;
  // What the value is made of: in the box on a line of its own under the name, after the point's date if that is written.
  readonly detail?: string;
  readonly date: string;
  // The point stands for more than its day (a week's average), so the box always writes its date. Else only when it is
  // earlier than the marked one, which is the box's heading.
  readonly isAlwaysDated?: boolean;
}

// A card with a chart, a line for each thing followed: the period's switch and the select of a year, the drawing
// (`LinesChart`, loaded apart from the app) and under it the legend. A tap or a mouse over it marks the nearest date and opens a box
// there with the real values. Screen readers get a table of the points instead of the drawing and its box. The page
// gives it the points, the lines, its words and how a point is written; the card's content is what it shows while there
// is nothing to chart (`hasLines`), except what is marked `chartHint`, which stands under the subtitle.
@Component({
  host: { class: 'block' },
  imports: [
    LinesChart,
    LineMarker,
    RadButton,
    RadCard,
    RadFormInputRadio,
    RadFormInputRadioGroup,
    RadFormInputSelect,
    RadSpinner,
    TranslocoDirective,
  ],
  selector: 'app-chart-card',
  templateUrl: './chart-card.html',
})
export class ChartCard<Id extends string, Point extends ChartPoint> {
  private readonly transloco = inject(TranslocoService);
  protected readonly reloadPage = inject(reloadPage);
  protected readonly language = inject(LanguageService).language;

  // Unique on the page: the card is named by its title.
  readonly titleId = input.required<string>();
  readonly texts = input.required<ChartTexts>();
  // The points last answered, which stay while another period's load; null until the first answer.
  readonly chart = input.required<ChartPoints<Id, Point> | null>();
  // Every line, in the order of the legend, with or without a point in the period.
  readonly lines = input.required<readonly ChartLine<Id>[]>();
  // What shows which way the points go: one for the chart, or one for each line. Named last in the legend; null for none.
  readonly trend = input<ChartTrends>(null);
  // Null for a chart without one, whose header then has no place for it.
  readonly total = input<ChartTotal | null>(null);
  // What the points measure: how high each is drawn, the axes, and the text of a change, if they have one.
  readonly scale = input.required<ChartScale<Point>>();
  readonly describePoint = input.required<(id: Id, point: Point) => PointTexts>();
  readonly failed = input.required<boolean>();
  readonly loading = input.required<boolean>();
  // Whether there is anything to chart, in this period or another.
  readonly hasLines = input.required<boolean>();
  // Those the switch offers.
  readonly periods = input(usualPeriods);
  // Null for a chart of the whole history, which has no switch.
  readonly period = input<ChartPeriod | null>(null);
  // The calendar years to pick from beside the switch, oldest first; none for a chart without that choice.
  readonly years = input<readonly number[]>([]);
  // The year picked in place of the period, which the page goes back to once none is; null for none.
  readonly year = input<number | null>(null);
  // As `localDay` gives it.
  readonly today = input.required<number>();
  // How the box's heading writes the marked date, for points that stand for a week or a month; else as a date.
  readonly formatMarkedDate = input<((date: string) => string) | null>(null);
  // What else the box says about the marked date.
  readonly describeDay = input<((date: string) => readonly DayRow[]) | null>(null);
  // Which dates the screen readers' table has, on a chart with too many to read; else every one.
  readonly isInTable = input<((date: string) => boolean) | null>(null);
  // A higher drawing, for a box with more rows.
  readonly isTall = input(false);
  // Null for a chart without one. Shown beside the periods, so only with them.
  readonly filter = input<ChartFilter | null>(null);
  readonly filterPicked = output<string | null>();
  readonly periodPicked = output<ChartPeriod>();
  // Null for "Year", which goes back to the period.
  readonly yearPicked = output<number | null>();
  readonly retry = output();

  protected readonly trends = computed(() => trendsOf(this.trend()));
  // "Year" stands first, for none picked, then the latest year, the one picked most.
  protected readonly yearOptions = computed(() => {
    // Read for the language: the name follows a switch.
    this.language();
    return [
      { value: null, label: this.transloco.translate<string>('charts.year') },
      ...this.years()
        .map((year) => ({ value: year, label: String(year) }))
        .reverse(),
    ];
  });
  // Of the drawing, and of what stands in its place.
  protected readonly heightClass = computed(() => (this.isTall() ? 'h-72' : 'h-64'));
  protected readonly dates = computed(() => chartDates(this.chart() ?? {}));
  // The tapped or hovered date, until the chart no longer has it (an entry deleted); null for none.
  protected readonly markedDate = linkedSignal<string[], string | null>({
    source: this.dates,
    computation: (dates, previous) => dates.find((date) => date === previous?.value) ?? null,
  });
  // The box at the marked date: every line that has started by then, with its last value up to it.
  protected readonly box = computed(() => {
    const chart = this.chart();
    const markedDate = this.markedDate();
    if (chart === null || markedDate === null) {
      return null;
    }
    const points = new Map(pointsAt(chart, markedDate).map(({ id, point }) => [id, point]));
    return {
      heading: this.formatMarkedDate()?.(markedDate) ?? formatIsoDate(markedDate, this.today(), this.language()),
      rows: this.lines().flatMap((line) => {
        const point = points.get(line.id);
        if (!point) {
          return [];
        }
        const { value, detail, date, isAlwaysDated } = this.describePoint()(line.id, point);
        return [
          {
            line,
            value,
            detail,
            ownDate: isAlwaysDated || point.date !== markedDate ? date : null,
            change: this.changeOf(point),
          },
        ];
      }),
      dayRows: this.describeDay()?.(markedDate) ?? [],
    };
  });
  protected readonly tableRows = computed(() =>
    this.lines().flatMap(({ id, label }) =>
      (this.chart()?.[id] ?? [])
        .filter(({ date }) => this.isInTable()?.(date) ?? true)
        .map((point) => ({
          key: `${id} ${point.date}`,
          label,
          ...this.describePoint()(id, point),
          change: this.changeOf(point),
        })),
    ),
  );

  protected pickPeriod(period: ChartPeriod | null) {
    if (period !== null) {
      this.markedDate.set(null);
      this.periodPicked.emit(period);
    }
  }

  protected pickYear(year: number | null) {
    this.markedDate.set(null);
    this.yearPicked.emit(year);
  }

  protected pickFilter(value: string | null) {
    this.markedDate.set(null);
    this.filterPicked.emit(value);
  }

  // A tap on the marked date closes its box. While other points load, a tap does nothing: the old lines are still
  // there, and a box opened on them would stay open over the new period's.
  protected pickDate(date: string) {
    if (!this.loading()) {
      this.markedDate.update((markedDate) => (markedDate === date ? null : date));
    }
  }

  // Takes over the box a tap left open, so there is only ever one. Null, once the mouse leaves, closes it, also while other
  // points load. The same date again changes nothing, so the chart isn't drawn again.
  protected hoverDate(date: string | null) {
    if (date === null || !this.loading()) {
      this.markedDate.set(date);
    }
  }

  private changeOf(point: Point) {
    return this.scale().formatChange?.(point, this.language()) ?? null;
  }
}
