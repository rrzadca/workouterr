import type { ActivitySummaryResponse, SessionSummaryResponse } from '@workouterr/api-client';
import { byMonth, filterEntries, historyEntries } from './history-entries';

function session(id: string, startedAt: string, timeZone = 'Europe/Warsaw'): SessionSummaryResponse {
  return {
    id,
    version: 1,
    startedAt,
    timeZone,
    finishedAt: startedAt,
    routineName: 'Legs',
    planName: null,
    loggedSets: 0,
    weightLifted: 0,
  };
}

function activity(id: string, startedAt: string, localDate: string): ActivitySummaryResponse {
  return {
    id,
    name: 'Morning loop',
    sport: 'Ride',
    sportType: 'Ride',
    startedAt,
    localDate,
    distanceMeters: null,
    movingTimeSeconds: null,
  };
}

function monthsOf(...entries: Parameters<typeof byMonth>) {
  return byMonth(...entries).map((month) => [month.label, month.rows.map((row) => row.entry.record.id)]);
}

describe('historyEntries', () => {
  it('puts sessions and activities in one list, latest first, whatever order each came in', () => {
    const entries = historyEntries(
      [session('evening', '2026-12-19T17:00:00Z'), session('monday', '2026-12-14T17:00:00Z')],
      [
        activity('wednesday', '2026-12-16T09:00:00Z', '2026-12-16'),
        activity('morning', '2026-12-19T09:00:00Z', '2026-12-19'),
        activity('night', '2026-12-19T20:00:00Z', '2026-12-19'),
      ],
    );

    expect(entries.map((entry) => entry.record.id)).toEqual(['night', 'evening', 'morning', 'wednesday', 'monday']);
    expect(entries.map((entry) => entry.kind)).toEqual(['activity', 'session', 'activity', 'activity', 'session']);
  });

  it('shows each month once when entries from different time zones fall around its turn', () => {
    const entries = historyEntries(
      [
        // 1 December, 00:30 in Warsaw.
        session('warsaw december', '2026-11-30T23:30:00Z'),
        // 30 November, 21:00 in New York: later than the one above, on an earlier date.
        session('new york november', '2026-12-01T02:00:00Z', 'America/New_York'),
      ],
      [
        // 30 November, 20:00 in New York.
        activity('ride november', '2026-12-01T01:00:00Z', '2026-11-30'),
        // 1 December, 00:10 in Warsaw.
        activity('walk december', '2026-11-30T23:10:00Z', '2026-12-01'),
      ],
    );

    expect(monthsOf(entries, 'en')).toEqual([
      ['December 2026', ['warsaw december', 'walk december']],
      ['November 2026', ['new york november', 'ride november']],
    ]);
  });
});

describe('byMonth', () => {
  it('groups the entries by the month they were done in, on their own clock', () => {
    const entries = historyEntries(
      [
        // 1 December in Warsaw, still 30 November in UTC.
        session('a', '2026-11-30T23:30:00Z'),
        session('b', '2026-11-28T17:00:00Z'),
        // 31 October in New York, 1 November in UTC.
        session('c', '2026-11-01T02:00:00Z', 'America/New_York'),
      ],
      [activity('d', '2025-11-28T17:00:00Z', '2025-11-28')],
    );

    expect(monthsOf(entries, 'en')).toEqual([
      ['December 2026', ['a']],
      ['November 2026', ['b']],
      ['October 2026', ['c']],
      ['November 2025', ['d']],
    ]);
    expect(byMonth(entries, 'pl')[0].label).toBe('grudzień 2026');
  });

  it("writes each entry's day tile on its local date, in the language", () => {
    const entries = historyEntries(
      [session('a', '2026-11-30T23:30:00Z')],
      [activity('b', '2026-12-01T02:00:00Z', '2026-11-30')],
    );
    const tiles = (language: string) =>
      byMonth(entries, language).flatMap((month) => month.rows.map((row) => row.tile));

    expect(tiles('en')).toEqual([
      { day: '1', weekday: 'Tue' },
      { day: '30', weekday: 'Mon' },
    ]);
    expect(tiles('pl')[0]).toEqual({ day: '1', weekday: 'wt.' });
  });
});

describe('filterEntries', () => {
  const entries = historyEntries(
    [session('session', '2026-12-19T17:00:00Z')],
    [activity('december', '2026-12-19T09:00:00Z', '2026-12-19'), activity('may', '2026-05-02T09:00:00Z', '2026-05-02')],
  );

  it('keeps one kind, under the months that have any', () => {
    expect(monthsOf(filterEntries(entries, 'sessions'), 'en')).toEqual([['December 2026', ['session']]]);
    expect(monthsOf(filterEntries(entries, 'activities'), 'en')).toEqual([
      ['December 2026', ['december']],
      ['May 2026', ['may']],
    ]);
    expect(filterEntries(entries, 'all')).toEqual(entries);
  });
});
