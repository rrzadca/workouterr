import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { LanguageService } from '../../../core/i18n/language';
import { formatDuration, formatLoggedSets, type ExerciseViewFormat } from '../../history/history-format';
import { activityView } from '../../activities/activity-format';
import { weekDays, weekTitle, type WeekEntry } from './week';
import { WeekNavigation } from './week-navigation';

// The start page's card with a week, Monday to Sunday: a tick on each day a session was finished, today outlined, and
// what was done, sessions and stored activities together: a name and its details, under the day or, where the days are
// too narrow for text (a phone), in a list under the week. Previous / next move between weeks (never past the current
// one), and "This week" returns to it; the week and what was done in it come from `WeekNavigation`, which `Home`
// provides.
@Component({
  host: { '(document:visibilitychange)': 'navigation.updateNow()' },
  imports: [RadButton, RadIcon, TranslocoDirective],
  selector: 'app-week-card',
  templateUrl: './week-card.html',
})
export class WeekCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  protected readonly navigation = inject(WeekNavigation);

  // The week's range ("Nov 30 – Dec 6"); null on the current week, which the template calls "This week".
  protected readonly title = computed(() =>
    weekTitle(this.navigation.monday(), this.navigation.today(), this.languages.language()),
  );
  protected readonly days = computed(() => {
    const language = this.languages.language();
    const format = {
      language,
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
    const done = { sessions: this.navigation.sessions(), activities: this.navigation.activities() };
    return weekDays(this.navigation.monday(), done, this.navigation.today(), language).map((day) => ({
      ...day,
      entries: day.entries.map((entry) => ({ id: entry.record.id, ...entryView(entry, format) })),
    }));
  });
  protected readonly daysWithEntries = computed(() => this.days().filter((day) => day.entries.length > 0));
}

// What the card writes of an entry. Only an activity has an icon, its sport's.
function entryView({ kind, record }: WeekEntry, format: ExerciseViewFormat) {
  return kind === 'activity'
    ? activityView(record, format)
    : {
        icon: null,
        title: record.routineName,
        details: [formatDuration(record, format), formatLoggedSets(record, format)],
      };
}
