import { httpResource } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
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

// The start page's last card: the current calendar year in four parts (project scope, Session tracking), from
// `GET /api/progress/year-summary`. It loads, fails and tries again on its own, so the page never waits for it. A new
// date is a new request, and the resource forgets the old answer with it, so an old year's numbers never stand under a
// new one.
@Component({
  imports: [RadButton, RadIcon, RadSpinner, TranslocoDirective],
  selector: 'app-year-card',
  templateUrl: './year-card.html',
})
export class YearCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  // As `localDay` gives it.
  readonly today = input.required<number>();

  protected readonly year = httpResource(
    () => ({ url: '/api/progress/year-summary', params: { today: isoDate(this.today()) } }),
    { parse: GetYearSummaryResponse.parse },
  );
  // Null until the numbers arrive. Every part is always there, with 0 for nothing. A value's label is a key under
  // `activities.labels`, which only screen readers hear; a number of trainings is named by its part.
  protected readonly parts = computed(() => {
    if (!this.year.hasValue()) {
      return null;
    }
    const { rides, hikes, walks, weightTrainings } = this.year.value();
    const language = this.languages.language();
    const format: ExerciseViewFormat = {
      language,
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
    const grouped = (value: number) => formatGroupedDecimal(value, language);
    const distance = ({ kilometers }: { kilometers: number }) => ({
      label: 'distance',
      text: withUnitsAttached(formatGroupedKilometers(kilometers, format)),
    });
    const elevationGain = ({ elevationGainMeters }: { elevationGainMeters: number }) => ({
      label: 'elevationGain',
      text: withUnitsAttached(format.translate('activities.elevationGain', { value: grouped(elevationGainMeters) })),
    });
    return [
      { name: 'rides', icon: 'bike', values: [distance(rides), elevationGain(rides)] },
      { name: 'hikes', icon: 'mountain', values: [distance(hikes), elevationGain(hikes)] },
      {
        name: 'walks',
        icon: 'footprints',
        values: [
          distance(walks),
          {
            label: 'movingTime',
            text: withUnitsAttached(formatDurationSeconds(walks.movingTimeMinutes * 60, format)),
          },
        ],
      },
      { name: 'weightTraining', icon: 'dumbbell', values: [{ label: null, text: grouped(weightTrainings) }] },
    ] as const;
  });
}

// A number never breaks from its unit in a narrow column; a time still breaks between its hours and its minutes.
function withUnitsAttached(text: string) {
  return text.replace(/(\d) (?=\D)/g, '$1\u00a0');
}
