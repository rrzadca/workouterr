import { httpResource } from '@angular/common/http';
import { afterRenderEffect, Component, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog, type RadDialogRef } from '@rrzadca/radinf-ui/dialog';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import {
  type BodyChartPeriod,
  type BodyChartResponse,
  type BodyOverviewResponse,
  type BodyWeightWeekResponse,
  GetBodyChartResponse,
  GetBodyOverviewResponse,
} from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { formatDecimal, localDay } from '../../core/utils/format';
import { pluralKey } from '../../core/utils/plural';
import { isoDate, weekTitle } from '../../core/utils/week';
import { SidebarToggle } from '../../layout/sidebar-toggle/sidebar-toggle';
import { AddMeasuresDialog } from './add-measures-dialog/add-measures-dialog';
import { AddWeightDialog } from './add-weight-dialog/add-weight-dialog';
import type { BodyEntryKind } from './body-api';
import { ChangesCard } from './changes-card/changes-card';
import { EntriesDialog, type EntriesDialogData, type EntryView } from './entries-dialog/entries-dialog';
import { LatestCard, type LastValueView, type WeekView } from './latest-card/latest-card';
import { entryKindOf, type LatestTile } from './latest-card/latest-tile';
import { formatAverage, formatEntryDate, measureNames, valueIn } from './measures-format';

// Body weight and measures (project scope, Body measures): the week's average weight and the last value of each measure
// (`LatestCard`), and behind its tiles the entries added last (`EntriesDialog`), all from `GET /api/body`, asked again
// after every change, so the average is always the API's. The API takes this device's date from the page, read again
// when the page is shown again: a page left open into a new week moves on to it. The chart under the card
// (`ChangesCard`) has a request of its own, `GET /api/body/chart`, so a period can change, or its load fail, without
// the card.
@Component({
  host: { '(document:visibilitychange)': 'updateNow()' },
  imports: [ChangesCard, LatestCard, RadButton, RadSpinner, SidebarToggle, TranslocoDirective],
  selector: 'app-measures',
  templateUrl: './measures.html',
})
export class Measures {
  private readonly dialog = inject(RadDialog);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  // The list of entries, while it is open.
  private openList: { kind: BodyEntryKind; dialogRef: RadDialogRef<unknown, EntriesDialog> } | null = null;

  private readonly latestCard = viewChild(LatestCard);
  private readonly now = signal(new Date());
  protected readonly today = computed(() => localDay(this.now()));
  protected readonly overview = httpResource(() => ({ url: '/api/body', params: { today: isoDate(this.today()) } }), {
    parse: GetBodyOverviewResponse.parse,
  });
  // The overview last answered: a resource forgets its value when its request changes, and a delete after midnight asks
  // for a new day, which must not empty an open list. A failure forgets it: what it held may be deleted by now.
  private readonly lastOverview = linkedSignal<
    { answer: BodyOverviewResponse | null; failed: boolean },
    BodyOverviewResponse | null
  >({
    source: () => ({
      answer: this.overview.hasValue() ? this.overview.value() : null,
      failed: !!this.overview.error(),
    }),
    computation: ({ answer, failed }, previous) => (failed ? null : (answer ?? previous?.value ?? null)),
  });
  protected readonly period = signal<BodyChartPeriod>('THREE_MONTHS');
  protected readonly chart = httpResource(
    () => ({ url: '/api/body/chart', params: { today: isoDate(this.today()), period: this.period() } }),
    { parse: GetBodyChartResponse.parse },
  );
  // The points last answered: a resource forgets its value when its request changes, and the old lines stay until the
  // new ones come.
  protected readonly lastChart = linkedSignal<BodyChartResponse | null, BodyChartResponse | null>({
    source: () => (this.chart.hasValue() ? this.chart.value() : null),
    computation: (answer, previous) => answer ?? previous?.value ?? null,
  });

  // The page's texts, once the overview has loaded; a reload after a change keeps the ones on screen until it answers.
  protected readonly view = computed(() => {
    const overview = this.lastOverview();
    if (overview === null) {
      return null;
    }
    const { weightWeek, lastMeasures, recentWeights, recentMeasures } = overview;
    return {
      week: weightWeek && this.weekView(weightWeek),
      weights: recentWeights.map(({ id, date, weightKg }) => this.entryView(id, date, [this.kilograms(weightKg)])),
      // None until measures are first added: the card then says so instead of four dashes.
      lastValues:
        recentMeasures.length === 0
          ? []
          : measureNames.map((name): LastValueView => {
              const last = lastMeasures[name];
              return { name, value: last && this.centimetres(last.cm), date: last && this.entryDate(last.date) };
            }),
      measures: recentMeasures.map((measures) =>
        this.entryView(
          measures.id,
          measures.date,
          measureNames.flatMap((name) => {
            const value = valueIn(measures, name);
            return value === null
              ? []
              : [`${this.transloco.translate(`measures.names.${name}`)} ${this.centimetres(value)}`];
          }),
        ),
      ),
    };
  });

  constructor() {
    // An open list closes when the page has answered with no entries of its kind, or has failed to load. After
    // rendering, so the focus finds the card as it is then.
    afterRenderEffect(() => {
      const view = this.view();
      if (this.openList && !view?.[this.openList.kind].length) {
        this.openList.dialogRef.close();
      }
    });
  }

  protected addWeight() {
    this.dialog.open<boolean>(AddWeightDialog).closed.subscribe((added) => this.reloadIf(added));
  }

  protected addMeasures() {
    this.dialog.open<boolean>(AddMeasuresDialog).closed.subscribe((added) => this.reloadIf(added));
  }

  // The weight's tile opens the last added weights, any measure's the last added measures, as an entry is deleted
  // whole.
  protected openEntries(tile: LatestTile) {
    const kind = entryKindOf(tile);
    const dialogRef = this.dialog.open<unknown, EntriesDialogData, EntriesDialog>(EntriesDialog, {
      data: {
        kind,
        entries: computed(() => this.view()?.[kind] ?? []),
        entryDeleted: () => this.reloadIf(true),
      },
    });
    this.openList = { kind, dialogRef };
    dialogRef.closed.subscribe(() => {
      this.openList = null;
      // Set here, not left to the dialog: Safari doesn't focus a tapped button, so the dialog can't know where to
      // return.
      this.latestCard()?.focusTile(tile);
    });
  }

  protected updateNow() {
    this.now.set(new Date());
  }

  private reloadIf(changed: boolean | undefined) {
    if (changed) {
      this.updateNow();
      this.overview.reload();
      this.chart.reload();
    }
  }

  private entryView(id: string, date: string, parts: string[]): EntryView {
    return { id, parts, entry: parts.join(', '), date: this.entryDate(date) };
  }

  private weekView({ from, averageKg, entryCount, changeKg }: BodyWeightWeekResponse): WeekView {
    const language = this.languages.language();
    return {
      title: weekTitle(Date.parse(from), this.today(), language),
      average: this.transloco.translate('measures.kilograms', { value: formatAverage(averageKg, language) }),
      count: this.transloco.translate(pluralKey('measures.weight.entryCount', entryCount, language), {
        count: entryCount,
      }),
      change:
        changeKg === null
          ? null
          : this.transloco.translate(
              `measures.weight.change.${changeKg < 0 ? 'less' : changeKg > 0 ? 'more' : 'same'}`,
              { value: formatAverage(Math.abs(changeKg), language) },
            ),
    };
  }

  private kilograms(value: number) {
    return this.transloco.translate('measures.kilograms', { value: formatDecimal(value, this.languages.language()) });
  }

  private centimetres(value: number) {
    return this.transloco.translate('measures.centimetres', { value: formatDecimal(value, this.languages.language()) });
  }

  private entryDate(date: string) {
    return formatEntryDate(date, this.today(), this.languages.language());
  }
}
