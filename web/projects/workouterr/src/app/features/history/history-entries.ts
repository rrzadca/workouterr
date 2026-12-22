import type { ActivitySummaryResponse, SessionSummaryResponse } from '@workouterr/api-client';
import { localDay } from '../../core/utils/format';

// The history's one list of finished sessions and stored activities (project scope, Session tracking → Session
// history).

// `day` is midnight UTC of the local date the entry started on, as `localDay` gives: a session's in its own time zone,
// an activity's stored one. Whatever is written from it is written in UTC for that reason.
export type HistoryEntry = { readonly day: number } & (
  | { readonly kind: 'session'; readonly record: SessionSummaryResponse }
  | { readonly kind: 'activity'; readonly record: ActivitySummaryResponse }
);

export const entryFilters = ['all', 'sessions', 'activities'] as const;
export type EntryFilter = (typeof entryFilters)[number];

// Latest first: by local date, then by start. The date comes first because the month is read from it: by the moment
// alone, entries from two time zones around the turn of a month could alternate months, and a heading would show twice.
export function historyEntries(
  sessions: readonly SessionSummaryResponse[],
  activities: readonly ActivitySummaryResponse[],
): HistoryEntry[] {
  return [
    ...sessions.map((record): HistoryEntry => ({
      kind: 'session',
      record,
      day: localDay(new Date(record.startedAt), record.timeZone),
    })),
    // A date alone is read as midnight UTC.
    ...activities.map((record): HistoryEntry => ({ kind: 'activity', record, day: Date.parse(record.localDate) })),
  ].sort(
    (first, second) =>
      second.day - first.day || Date.parse(second.record.startedAt) - Date.parse(first.record.startedAt),
  );
}

export function filterEntries(entries: readonly HistoryEntry[], filter: EntryFilter): readonly HistoryEntry[] {
  switch (filter) {
    case 'all':
      return entries;
    case 'sessions':
      return entries.filter((entry) => entry.kind === 'session');
    case 'activities':
      return entries.filter((entry) => entry.kind === 'activity');
  }
}

export interface HistoryMonth {
  readonly label: string;
  readonly rows: readonly HistoryRow[];
}

export interface HistoryRow {
  readonly entry: HistoryEntry;
  // The list's date tile: the day of the month and the short weekday ("28", "Sat").
  readonly tile: { readonly day: string; readonly weekday: string };
}

// The entries under the month each was done in ("November 2026"), keeping the list's order. Three formats serve the
// whole list: making one is slow, and an archive holds over a thousand entries.
export function byMonth(entries: readonly HistoryEntry[], language: string): HistoryMonth[] {
  const monthFormat = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dayFormat = new Intl.DateTimeFormat(language, { day: 'numeric', timeZone: 'UTC' });
  const weekdayFormat = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' });
  const months: { label: string; rows: HistoryRow[] }[] = [];
  for (const entry of entries) {
    const label = monthFormat.format(entry.day);
    const row = { entry, tile: { day: dayFormat.format(entry.day), weekday: weekdayFormat.format(entry.day) } };
    const last = months.at(-1);
    if (last?.label === label) {
      last.rows.push(row);
    } else {
      months.push({ label, rows: [row] });
    }
  }
  return months;
}
