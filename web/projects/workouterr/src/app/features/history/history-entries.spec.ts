import type { ActivitySummaryResponse, SessionSummaryResponse } from '@workouterr/api-client';
import { filterEntries, historyEntries } from './history-entries';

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

  it('goes by the local date first, then by the moment, across time zones', () => {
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

    expect(entries.map((entry) => entry.record.id)).toEqual([
      'warsaw december',
      'walk december',
      'new york november',
      'ride november',
    ]);
  });
});

describe('filterEntries', () => {
  const entries = historyEntries(
    [session('session', '2026-12-19T17:00:00Z')],
    [activity('december', '2026-12-19T09:00:00Z', '2026-12-19'), activity('may', '2026-05-02T09:00:00Z', '2026-05-02')],
  );

  it('keeps one kind, in the same order', () => {
    const idsOf = (filter: 'sessions' | 'activities') => filterEntries(entries, filter).map((entry) => entry.record.id);
    expect(idsOf('sessions')).toEqual(['session']);
    expect(idsOf('activities')).toEqual(['december', 'may']);
    expect(filterEntries(entries, 'all')).toEqual(entries);
  });
});
