import { NgTemplateOutlet } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadCard } from '@rrzadca/radinf-ui/card';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import {
  type BodyChartPeriod,
  type BodyChartResponse,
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
import {
  DeleteEntryDialog,
  type DeleteEntryDialogData,
  deleteEntryDescriptionId,
} from './delete-entry-dialog/delete-entry-dialog';
import { formatAverage, formatEntryDate, measureNames, valueIn } from './measures-format';

// Body weight and measures (project scope, Body measures): the week's average weight, the last value of each measure
// and the entries added last, all from `GET /api/body`, asked again after every change, so the average is always the
// API's. The API takes this device's date from the page, read again when the page is shown again: a page left open into
// a new week moves on to it. The chart under the cards (`ChangesCard`) has a request of its own, `GET /api/body/chart`,
// so a period can change, or its load fail, without the cards.
@Component({
  host: { '(document:visibilitychange)': 'updateNow()' },
  imports: [ChangesCard, NgTemplateOutlet, RadButton, RadCard, RadSpinner, SidebarToggle, TranslocoDirective],
  selector: 'app-measures',
  templateUrl: './measures.html',
})
export class Measures {
  private readonly dialog = inject(RadDialog);
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  private readonly now = signal(new Date());
  protected readonly today = computed(() => localDay(this.now()));
  protected readonly overview = httpResource(() => ({ url: '/api/body', params: { today: isoDate(this.today()) } }), {
    parse: GetBodyOverviewResponse.parse,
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
    if (!this.overview.hasValue()) {
      return null;
    }
    const { weightWeek, lastMeasures, recentWeights, recentMeasures } = this.overview.value();
    return {
      week: weightWeek && this.weekView(weightWeek),
      weights: recentWeights.map(({ id, date, weightKg }) => this.entryView(id, date, [this.kilograms(weightKg)])),
      // None until measures are first added: the card then says so instead of four dashes.
      lastValues:
        recentMeasures.length === 0
          ? []
          : measureNames.map((name) => {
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

  protected addWeight() {
    this.dialog.open<boolean>(AddWeightDialog).closed.subscribe((added) => this.reloadIf(added));
  }

  protected addMeasures() {
    this.dialog.open<boolean>(AddMeasuresDialog).closed.subscribe((added) => this.reloadIf(added));
  }

  protected deleteEntry(kind: BodyEntryKind, { id, entry, date }: Omit<DeleteEntryDialogData, 'kind'>) {
    this.dialog
      .open<boolean, DeleteEntryDialogData>(DeleteEntryDialog, {
        role: 'alertdialog',
        size: 'sm',
        ariaDescribedby: deleteEntryDescriptionId,
        data: { kind, id, entry, date },
      })
      .closed.subscribe((deleted) => this.reloadIf(deleted));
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

  // An entry of either list: its values apart, for the row, and as one text, for its Delete button and dialog.
  private entryView(id: string, date: string, parts: string[]) {
    return { id, parts, entry: parts.join(', '), date: this.entryDate(date) };
  }

  private weekView({ from, averageKg, entryCount, changeKg }: BodyWeightWeekResponse) {
    const language = this.languages.language();
    return {
      // Null on the current week, which the template calls "This week".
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
