import type { ActivitySummaryResponse, SessionSummaryResponse } from '@workouterr/api-client';
import { localDay } from '../../core/utils/format';
import { dayFormat, dayMs, isoDate } from '../../core/utils/week';

// What the week shows of a finished session (`GET /api/sessions` answers more).
export type WeekSession = Pick<SessionSummaryResponse, 'id' | 'startedAt' | 'timeZone' | 'finishedAt' | 'routineName'>;

// What the week shows of a stored activity (`GET /api/activities`).
export type WeekActivity = ActivitySummaryResponse;

export type WeekEntry =
  | { readonly kind: 'session'; readonly record: WeekSession }
  | { readonly kind: 'activity'; readonly record: WeekActivity };

// How a day is marked: with a session, with only activities, or (null) not at all.
export type DayMark = 'session' | 'activity' | null;

// A session decides the mark, whatever else was done that day.
function markOf(entries: readonly WeekEntry[]): DayMark {
  if (entries.some((entry) => entry.kind === 'session')) {
    return 'session';
  }
  return entries.length > 0 ? 'activity' : null;
}

// What was done, in any order.
export interface WeekDone {
  readonly sessions: readonly WeekSession[];
  readonly activities: readonly WeekActivity[];
}

// The week starting on `monday`, each day with what was done on it, sessions and activities together, earliest first. A
// session counts on the local date where it started (project scope, Session tracking), an activity on its stored local
// date; `today` is this device's. It looks at every entry for each day: a caller with many weeks (History) gives each only
// its own.
export function weekDays(monday: number, { sessions, activities }: WeekDone, today: number, language: string) {
  const byStart = [
    ...sessions.map((record) => ({
      day: localDay(new Date(record.startedAt), record.timeZone),
      entry: { kind: 'session', record } as WeekEntry,
    })),
    // A date alone is read as midnight UTC, as days are here.
    ...activities.map((record) => ({
      day: Date.parse(record.localDate),
      entry: { kind: 'activity', record } as WeekEntry,
    })),
  ].sort((first, second) => Date.parse(first.entry.record.startedAt) - Date.parse(second.entry.record.startedAt));
  const write = (day: number, style: Intl.DateTimeFormatOptions) => dayFormat(language, style).format(day);
  return Array.from({ length: 7 }, (_, index) => {
    const day = monday + index * dayMs;
    const entries = byStart.filter((done) => done.day === day).map((done) => done.entry);
    return {
      day,
      weekday: write(day, { weekday: 'short' }),
      dayOfMonth: write(day, { day: 'numeric' }),
      fullDate: write(day, { weekday: 'long', day: 'numeric', month: 'long' }),
      isToday: day === today,
      entries,
      mark: markOf(entries),
    };
  });
}

// The week's dates as `GET /api/sessions` and `GET /api/activities` take them: Monday to Sunday, both included.
export function weekRange(monday: number) {
  return { from: isoDate(monday), to: isoDate(monday + 6 * dayMs) };
}
