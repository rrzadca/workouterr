import { Component, computed, inject, input, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import type { SessionSummaryResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { localDay } from '../../../core/utils/format';
import { formatDuration, formatLoggedSets } from '../../history/history-format';

const dayMs = 86_400_000;

// What the week shows of a finished session (`GET /api/sessions` answers more).
export type WeekSession = Pick<
  SessionSummaryResponse,
  'id' | 'startedAt' | 'timeZone' | 'finishedAt' | 'routineName' | 'loggedSets'
>;

// The current week's days, Monday first in every language, each with the sessions finished on it, earliest first. A
// session counts on the local date where it started (project scope, Session tracking); the week is this device's.
export function currentWeek(sessions: readonly WeekSession[], now: Date, language: string) {
  const byStart = [...sessions].sort((first, second) => Date.parse(first.startedAt) - Date.parse(second.startedAt));
  const today = localDay(now);
  const daysSinceMonday = (new Date(today).getUTCDay() + 6) % 7;
  // `localDay` is midnight UTC of the date, so the dates are written in UTC too.
  const write = (day: number, style: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...style, timeZone: 'UTC' }).format(day);
  return Array.from({ length: 7 }, (_, index) => {
    const day = today + (index - daysSinceMonday) * dayMs;
    return {
      day,
      weekday: write(day, { weekday: 'short' }),
      dayOfMonth: write(day, { day: 'numeric' }),
      fullDate: write(day, { weekday: 'long', day: 'numeric', month: 'long' }),
      isToday: day === today,
      sessions: byStart.filter((session) => localDay(new Date(session.startedAt), session.timeZone) === day),
    };
  });
}

// The start page's card with the current week: a tick on each day a session was finished, today outlined,
// and what was done: each session's routine, duration and logged sets, under its day's tick or, where the days are too
// narrow for text (a phone), in a list under the week.
@Component({
  host: { '(document:visibilitychange)': 'updateNow()' },
  imports: [RadIcon, TranslocoDirective],
  selector: 'app-week-card',
  templateUrl: './week-card.html',
})
export class WeekCard {
  private readonly languages = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);

  readonly sessions = input.required<readonly WeekSession[]>();

  // Read again when the page is shown again: the iPad may have kept it open since another day.
  private readonly now = signal(new Date());
  protected readonly days = computed(() => {
    const language = this.languages.language();
    const format = {
      language,
      translate: (key: string, params: Record<string, unknown>) => this.transloco.translate(key, params),
    };
    return currentWeek(this.sessions(), this.now(), language).map((day) => ({
      ...day,
      sessions: day.sessions.map((session) => ({
        id: session.id,
        routineName: session.routineName,
        duration: formatDuration(session, format),
        loggedSets: formatLoggedSets(session, format),
      })),
    }));
  });
  protected readonly daysWithSessions = computed(() => this.days().filter((day) => day.sessions.length > 0));

  protected updateNow() {
    this.now.set(new Date());
  }
}
