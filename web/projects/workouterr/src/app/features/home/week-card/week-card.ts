import { Component, computed, inject } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { LanguageService } from '../../../core/i18n/language';
import { formatDuration, formatLoggedSets } from '../../history/history-format';
import { weekDays, weekTitle } from './week';
import { WeekNavigation } from './week-navigation';

// The start page's card with a week, Monday to Sunday: a tick on each day a session was finished, today outlined, and
// what was done: each session's routine, duration and logged sets, under its day's tick or, where the days are too
// narrow for text (a phone), in a list under the week. Previous / next move between weeks (never past the current
// one), and "This week" returns to it; the week and its sessions come from `WeekNavigation`, which `Home` provides.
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
    return weekDays(this.navigation.monday(), this.navigation.sessions(), this.navigation.today(), language).map(
      (day) => ({
        ...day,
        sessions: day.sessions.map((session) => ({
          id: session.id,
          routineName: session.routineName,
          duration: formatDuration(session, format),
          loggedSets: formatLoggedSets(session, format),
        })),
      }),
    );
  });
  protected readonly daysWithSessions = computed(() => this.days().filter((day) => day.sessions.length > 0));
}
