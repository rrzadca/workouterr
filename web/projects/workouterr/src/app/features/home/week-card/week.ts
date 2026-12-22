import type { ActivitySummaryResponse, SessionSummaryResponse } from '@workouterr/api-client';
import { localDay } from '../../../core/utils/format';

// Days here are what `localDay` gives: midnight UTC of a calendar date, so two dates are a whole number of days apart.
// They are written in UTC for that reason.
export const dayMs = 86_400_000;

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

// The Monday of the day's week: weeks run Monday to Sunday in every language.
export function mondayOf(day: number) {
  const daysSinceMonday = (new Date(day).getUTCDay() + 6) % 7;
  return day - daysSinceMonday * dayMs;
}

// The week starting on `monday`, each day with what was done on it, sessions and activities together, earliest first. A
// session counts on the local date where it started (project scope, Session tracking), an activity on its stored local
// date; `today` is this device's.
export function weekDays(
  monday: number,
  { sessions, activities }: { readonly sessions: readonly WeekSession[]; readonly activities: readonly WeekActivity[] },
  today: number,
  language: string,
) {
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
  const write = (day: number, style: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { ...style, timeZone: 'UTC' }).format(day);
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

// The card's title for the week starting on `monday`: null on the current week (the card says "This week"), else its
// range in the language's own form ("Nov 30 – Dec 6", "30 lis–6 gru"), with the year when the week isn't wholly in
// today's.
export function weekTitle(monday: number, today: number, language: string) {
  if (monday === mondayOf(today)) {
    return null;
  }
  const sunday = monday + 6 * dayMs;
  const year = new Date(today).getUTCFullYear();
  const inThisYear = new Date(monday).getUTCFullYear() === year && new Date(sunday).getUTCFullYear() === year;
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
    ...(inThisYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).formatRange(monday, sunday);
}

// The week's dates as `GET /api/sessions` and `GET /api/activities` take them: Monday to Sunday, both included.
export function weekRange(monday: number) {
  const isoDate = (day: number) => new Date(day).toISOString().slice(0, 10);
  return { from: isoDate(monday), to: isoDate(monday + 6 * dayMs) };
}
