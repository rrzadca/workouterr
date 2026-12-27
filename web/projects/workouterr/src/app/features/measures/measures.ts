import { httpResource } from '@angular/common/http';
import { afterRenderEffect, Component, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadDialog, type RadDialogRef } from '@rrzadca/radinf-ui/dialog';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import {
  type BodyOverviewResponse,
  type BodyWeightWeekResponse,
  type FtpPointResponse,
  GetBodyOverviewResponse,
  type NormalWeightResponse,
} from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { formatDecimal, localDay } from '../../core/utils/format';
import { formatIsoDate, isoDate, weekTitle } from '../../core/utils/week';
import { PageLayout } from '../../layout/page-layout/page-layout';
import { AddFtpDialog } from './add-ftp-dialog/add-ftp-dialog';
import { AddMeasuresDialog } from './add-measures-dialog/add-measures-dialog';
import { AddWeightDialog } from './add-weight-dialog/add-weight-dialog';
import { BmiDialog, type BmiDialogData, type NormalWeightView } from './bmi-dialog/bmi-dialog';
import type { BmiView } from './bmi-tile/bmi-tile';
import type { BodyEntryKind } from './body-api';
import { bodyChart } from './body-chart';
import { EntriesDialog, type EntriesDialogData, type EntryView } from './entries-dialog/entries-dialog';
import { FtpCard } from './ftp-card/ftp-card';
import { type FtpView, LatestCard, type WeekView } from './latest-card/latest-card';
import { type EntriesTile, entryKindOf } from './latest-card/latest-tile';
import { MeasuresChartCard } from './measures-chart-card/measures-chart-card';
import { formatAverage, formatWattsPerKilogram } from './measures-format';
import { WeightChartCard } from './weight-chart-card/weight-chart-card';

// Body weight and measures (project scope, Body measures): the latest FTP, the week's average weight and the BMI
// (`LatestCard`), behind the first two the entries added last (`EntriesDialog`) and behind the BMI its ranges
// (`BmiDialog`), all from `GET /api/body`, asked again after every change, so the average is always the API's. The
// measures have no list: they are on their chart alone.
// The API takes this device's date from the page, read again when the page is shown again: a page left open into a new
// week moves on to it. The charts of the weight (`WeightChartCard`) and of the measures (`MeasuresChartCard`) have
// a request each (`bodyChart`), so a period can change, or a load fail, without the rest of the page. So does the FTP's
// (`FtpCard`), there once a result is.
@Component({
  host: { '(document:visibilitychange)': 'updateNow()' },
  imports: [
    FtpCard,
    LatestCard,
    MeasuresChartCard,
    PageLayout,
    RadButton,
    RadSpinner,
    TranslocoDirective,
    WeightChartCard,
  ],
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
  // Counts the page's changes of the entries, for the FTP card.
  protected readonly revision = signal(0);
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
  // Asked for with the overview, not by the cards, which are there only once it has answered.
  protected readonly weightChart = bodyChart(this.today);
  protected readonly measuresChart = bodyChart(this.today);

  // The page's texts, once the overview has loaded; a reload after a change keeps the ones on screen until it answers.
  protected readonly view = computed(() => {
    const overview = this.lastOverview();
    if (overview === null) {
      return null;
    }
    // An API older than task 78 has no FTP.
    const { weightWeek, recentWeights, recentMeasures, latestFtp, recentFtp } = overview;
    const week = weightWeek && this.weekView(weightWeek);
    return {
      week,
      bmi: this.bmiView(overview, week),
      weights: recentWeights.map(({ id, date, weightKg, ftpResults }) => ({
        ...this.entryView(id, date, this.kilograms(weightKg)),
        // An API older than task 83 names none, and deletes none.
        ftpResults: (ftpResults ?? []).map((result) => ({ id: result.id, watts: this.watts(result.watts) })),
      })),
      // For each chart: an empty period can't tell whether there is anything in another.
      hasWeights: recentWeights.length > 0,
      hasMeasures: recentMeasures.length > 0,
      latestFtp: latestFtp ? this.ftpView(latestFtp) : null,
      ftp: (recentFtp ?? []).map(({ id, date, watts }) => this.entryView(id, date, this.watts(watts))),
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

  protected addFtp() {
    this.dialog.open<boolean>(AddFtpDialog).closed.subscribe((added) => this.reloadIf(added));
  }

  protected openTileEntries(tile: EntriesTile) {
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

  protected openBmi() {
    const bmi = this.lastOverview()?.bmi;
    const week = this.view()?.week;
    if (!bmi || !week) {
      return;
    }
    this.dialog
      .open<unknown, BmiDialogData>(BmiDialog, {
        data: {
          value: formatAverage(bmi.value, this.languages.language()),
          range: bmi.range,
          average: week.average,
          week: week.title,
          normalWeight: bmi.normalWeight ? this.normalWeightView(bmi.normalWeight) : null,
        },
      })
      // As after a list: Safari doesn't focus a tapped button.
      .closed.subscribe(() => this.latestCard()?.focusTile('bmi'));
  }

  protected updateNow() {
    this.now.set(new Date());
  }

  private reloadIf(changed: boolean | undefined) {
    if (changed) {
      this.updateNow();
      this.overview.reload();
      this.weightChart.reload();
      this.measuresChart.reload();
      this.revision.update((revision) => revision + 1);
    }
  }

  private entryView(id: string, date: string, entry: string): EntryView {
    return { id, entry, date: this.entryDate(date), ftpResults: [] };
  }

  private weekView({ from, averageKg }: BodyWeightWeekResponse): WeekView {
    const language = this.languages.language();
    return {
      title: weekTitle(Date.parse(from), this.today(), language),
      average: this.transloco.translate('measures.kilograms', { value: formatAverage(averageKg, language) }),
    };
  }

  private normalWeightView({ lightestKg, heaviestKg, distanceKg }: NormalWeightResponse): NormalWeightView {
    const format = (kilograms: number) => formatAverage(kilograms, this.languages.language());
    return {
      lightest: format(lightestKg),
      heaviest: format(heaviestKg),
      distance: this.transloco.translate('measures.kilograms', { value: format(distanceKg) }),
    };
  }

  // Null from an API older than task 88, which doesn't say whether there is a height.
  private bmiView({ bmi, hasHeight }: BodyOverviewResponse, week: WeekView | null): BmiView | null {
    if (bmi) {
      const value = formatAverage(bmi.value, this.languages.language());
      return { state: 'value', value, range: bmi.range, week: week?.title ?? null };
    }
    if (hasHeight == null) {
      return null;
    }
    return { state: hasHeight ? 'noWeight' : 'noHeight' };
  }

  private ftpView({ date, watts, wattsPerKilogram }: FtpPointResponse): FtpView {
    return {
      value: this.watts(watts),
      wattsPerKilogram:
        wattsPerKilogram === null
          ? null
          : this.transloco.translate('measures.wattsPerKilogram', {
              value: formatWattsPerKilogram(wattsPerKilogram, this.languages.language()),
            }),
      date: this.entryDate(date),
    };
  }

  private watts(value: number) {
    return this.transloco.translate('measures.watts', { value: formatDecimal(value, this.languages.language()) });
  }

  private kilograms(value: number) {
    return this.transloco.translate('measures.kilograms', { value: formatDecimal(value, this.languages.language()) });
  }

  private entryDate(date: string) {
    return formatIsoDate(date, this.today(), this.languages.language());
  }
}
