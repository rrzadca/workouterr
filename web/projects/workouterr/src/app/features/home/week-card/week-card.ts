import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { LanguageService } from '../../../core/i18n/language';
import { weekTitle } from '../../../core/utils/week';
import { formatDuration, type ExerciseViewFormat } from '../../history/history-format';
import { formatDistance, formatMovingTime } from '../../activities/activity-format';
import { sportOf } from '../../activities/sports';
import { weekDays, type DayMark, type WeekEntry } from './week';
import { WeekNavigation } from './week-navigation';

// The start page's card with a week, Monday to Sunday: a tick on each day a session was finished, a quieter one on each
// with only activities, today outlined, and what was done, sessions and stored activities together: an icon, a name and
// a duration or distance, under the day or, where the days are too narrow for text (a phone), in a list under the week.
// Each opens its card in the history. Previous / next move between weeks (never past the current one), and "This week"
// returns to it; the week and what was done in it come from `WeekNavigation`, which `Home` provides.
@Component({
  host: { '(document:visibilitychange)': 'navigation.updateNow()' },
  imports: [RadButton, RadIcon, RouterLink, TranslocoDirective],
  selector: 'app-week-card',
  templateUrl: './week-card.html',
})
export class WeekCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  protected readonly navigation = inject(WeekNavigation);

  // The day's circle, by its mark.
  protected readonly markColours = {
    session: 'bg-accent text-text-on-accent',
    activity: 'bg-accent-soft text-accent-hover',
    none: 'bg-surface-sunken text-text-muted',
  } as const satisfies Record<NonNullable<DayMark> | 'none', string>;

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

// What the card shows of an entry: its icon, named for screen readers as nothing else tells the sport (or a session from
// weight training, which has the dumbbell too), its name, and one detail (null when an activity has none).
function entryView({ kind, record }: WeekEntry, format: ExerciseViewFormat) {
  if (kind === 'session') {
    return {
      icon: 'dumbbell' as const,
      iconLabel: format.translate('home.week.session', {}),
      title: record.routineName,
      detail: formatDuration(record, format),
    };
  }
  const sport = sportOf(record, format.translate);
  return {
    icon: sport.icon,
    iconLabel: sport.name,
    title: record.name,
    // A sport without a distance (yoga, a gym workout from the watch) shows how long it took instead.
    detail: formatDistance(record.distanceMeters, format) ?? formatMovingTime(record.movingTimeSeconds, format),
  };
}
