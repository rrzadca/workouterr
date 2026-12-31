import { httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { RadSpinner } from '@rrzadca/radinf-ui/spinner';
import { GetYearSummaryResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { formatGroupedDecimal } from '../../../core/utils/format';
import { isoDate } from '../../../core/utils/week';
import { formatGroupedKilometers } from '../../activities/activity-format';
import { formatDurationSeconds, type ExerciseViewFormat } from '../../history/history-format';
import { PageDate } from '../../../core/utils/page-date';

// The start page's last card: a calendar year in four parts (project scope, Session tracking), the current one when the
// page opens, from `GET /api/progress/year-summary`. It loads, fails and tries again on its own, so the page never waits
// for it. Previous / next move between years (never past the current one), and "This year" returns to it.
// The card follows today until the user moves (`chosenYear` null), so a page left open into a new year moves on to it; a
// year moved to stays shown.
@Component({
  imports: [RadButton, RadIcon, RadSpinner, TranslocoDirective],
  selector: 'app-year-card',
  templateUrl: './year-card.html',
})
export class YearCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  private readonly pageDate = inject(PageDate);

  // The year the user moved to; null while the card follows today.
  private readonly chosenYear = signal<number | null>(null);
  // `today` is midnight UTC of the date.
  private readonly currentYear = computed(() => new Date(this.pageDate.today()).getUTCFullYear());
  protected readonly year = computed(() => this.chosenYear() ?? this.currentYear());
  protected readonly isCurrent = computed(() => this.year() === this.currentYear());

  // Another year is another request: the resource cancels the open one and forgets the old answer, so a year's numbers
  // never stand under another's title. The current year is asked for by today's date alone: the API holds a date from a
  // wrong clock to a possible one, but refuses a year that hasn't come.
  protected readonly summary = httpResource(
    () => {
      const params: Record<string, string | number> = { today: isoDate(this.pageDate.today()) };
      if (!this.isCurrent()) {
        params['year'] = this.year();
      }
      return { url: '/api/progress/year-summary', params };
    },
    { parse: GetYearSummaryResponse.parse },
  );
  // The spinner: for numbers not there yet, not for those shown while they are asked for again.
  protected readonly isWaiting = computed(() => this.summary.isLoading() && !this.summary.hasValue());
  // A resource keeps its error while it asks again, so loading comes first.
  protected readonly failed = computed(() => !this.summary.isLoading() && this.summary.error() !== undefined);
  // Every part is always there, with 0 for nothing; a number's text is null until it arrives. A value's label is a key
  // under `activities.labels`, which only screen readers hear; a number of trainings is named by its part.
  protected readonly parts = computed(() => {
    const summary = this.summary.hasValue() ? this.summary.value() : null;
    const language = this.languages.language();
    const format: ExerciseViewFormat = {
      language,
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
    const grouped = (value: number) => formatGroupedDecimal(value, language);
    const distance = (part: { kilometers: number } | undefined) => ({
      label: 'distance',
      text: part ? withUnitsAttached(formatGroupedKilometers(part.kilometers, format)) : null,
    });
    const elevationGain = (part: { elevationGainMeters: number } | undefined) => ({
      label: 'elevationGain',
      text: part
        ? withUnitsAttached(format.translate('activities.elevationGain', { value: grouped(part.elevationGainMeters) }))
        : null,
    });
    const movingTime = (part: { movingTimeMinutes: number } | undefined) => ({
      label: 'movingTime',
      text: part ? withUnitsAttached(formatDurationSeconds(part.movingTimeMinutes * 60, format)) : null,
    });
    return [
      { name: 'rides', icon: 'bike', values: [distance(summary?.rides), elevationGain(summary?.rides)] },
      { name: 'hikes', icon: 'mountain', values: [distance(summary?.hikes), elevationGain(summary?.hikes)] },
      { name: 'walks', icon: 'footprints', values: [distance(summary?.walks), movingTime(summary?.walks)] },
      {
        name: 'weightTraining',
        icon: 'dumbbell',
        values: [{ label: null, text: summary ? grouped(summary.weightTrainings) : null }],
      },
    ] as const;
  });

  // Asks for the shown year again: what was done in it changed.
  reload() {
    this.summary.reload();
  }

  // Each move reads the date again first, as the week's do: the page may have been open since another year.
  protected previous() {
    this.pageDate.readAgain();
    this.chosenYear.set(this.year() - 1);
  }

  protected next() {
    this.pageDate.readAgain();
    if (this.isCurrent()) {
      return;
    }
    const year = this.year() + 1;
    // Back on the current year, the card follows today again.
    this.chosenYear.set(year >= this.currentYear() ? null : year);
  }

  protected thisYear() {
    this.pageDate.readAgain();
    this.chosenYear.set(null);
  }
}

// A number never breaks from its unit in a narrow column; a time still breaks between its hours and its minutes.
function withUnitsAttached(text: string) {
  return text.replace(/(\d) (?=\D)/g, '$1\u00a0');
}
