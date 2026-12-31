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

// Latest first: by local date, then by start. The date comes first because an entry's week is read from it: by the moment
// alone, the first or the last of the list could be in another week than the history starts or ends with.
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
