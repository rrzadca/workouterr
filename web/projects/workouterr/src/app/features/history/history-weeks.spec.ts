import type { ActivitySummaryResponse } from '@workouterr/api-client';
import { dayMs, isoDate } from '../../core/utils/week';
import { historyEntries } from './history-entries';
import { drawnWeekCount, historyWeeks, weeksByMonth } from './history-weeks';

// An activity named after its date.
function activityOn(localDate: string): ActivitySummaryResponse {
  return {
    id: localDate,
    name: localDate,
    sport: 'Ride',
    sportType: 'Ride',
    startedAt: `${localDate}T10:00:00Z`,
    localDate,
    distanceMeters: null,
    movingTimeSeconds: null,
  };
}

const day = (date: string) => Date.parse(date);
const entriesOn = (...dates: string[]) => historyEntries([], dates.map(activityOn));
const weeksOf = (dates: string[], today: string) => historyWeeks(entriesOn(...dates), day(today));
const mondays = (weeks: readonly { monday: number }[]) => weeks.map(({ monday }) => isoDate(monday));

describe('historyWeeks', () => {
  // AC-1
  it('runs from the current week back to the first entry, without a gap, each with what was done in it', () => {
    const weeks = weeksOf(['2026-11-29', '2026-12-16', '2026-12-14', '2026-12-13'], '2026-12-31');

    expect(weeks.map(({ monday, done }) => [isoDate(monday), done.activities.map(({ id }) => id).sort()])).toEqual([
      ['2026-12-28', []],
      ['2026-12-21', []],
      ['2026-12-14', ['2026-12-14', '2026-12-16']],
      ['2026-12-07', ['2026-12-13']],
      ['2026-11-30', []],
      // A Sunday, the last day of its week.
      ['2026-11-23', ['2026-11-29']],
    ]);
  });

  it('puts a session in the week of its own local date', () => {
    const session = {
      id: 'new york',
      version: 1,
      // Sunday evening in New York, already Monday in UTC.
      startedAt: '2026-12-14T01:00:00Z',
      timeZone: 'America/New_York',
      finishedAt: '2026-12-14T02:00:00Z',
      routineName: 'Legs',
      planName: null,
      loggedSets: 0,
      weightLifted: 0,
    };

    const weeks = historyWeeks(historyEntries([session], []), day('2026-12-16'));

    expect(weeks.map(({ monday, done }) => [isoDate(monday), done.sessions.length])).toEqual([
      ['2026-12-14', 0],
      ['2026-12-07', 1],
    ]);
  });

  // AC-3
  it('starts at the week of an entry later than the current one', () => {
    // Today is Sunday here, and already Monday where the entry was recorded.
    expect(mondays(weeksOf(['2026-12-21', '2026-12-08'], '2026-12-20'))).toEqual([
      '2026-12-21',
      '2026-12-14',
      '2026-12-07',
    ]);
  });

  it('has no weeks without entries', () => {
    expect(weeksOf([], '2026-12-20')).toEqual([]);
  });
});

describe('weeksByMonth', () => {
  const monthsOf = (dates: string[], today: string, language = 'en') =>
    weeksByMonth(weeksOf(dates, today), day(today), language).map(({ name, weeks }) => [name, mondays(weeks)]);

  // AC-1
  it('keeps a week across two months whole, under the month with most of its days', () => {
    expect(monthsOf(['2026-09-21'], '2026-11-05')).toEqual([
      ['November', ['2026-11-02']],
      // Oct 26 – Nov 1 has six days of October; Sep 28 – Oct 4 four of October.
      ['October', ['2026-10-26', '2026-10-19', '2026-10-12', '2026-10-05', '2026-09-28']],
      ['September', ['2026-09-21']],
    ]);
  });

  // AC-1 and AC-2
  it('puts a week across two years under the one with most of its days, and names the year of another year', () => {
    // Dec 28 – Jan 3: four days of December.
    expect(monthsOf(['2026-12-28'], '2027-01-05')).toEqual([
      ['January', ['2027-01-04']],
      ['December 2026', ['2026-12-28']],
    ]);
    // In that week's last days, the current week is still December's, by then of the year before.
    expect(monthsOf(['2026-12-28'], '2027-01-02')).toEqual([['December 2026', ['2026-12-28']]]);
  });

  // AC-1
  it('has a month with nothing in it', () => {
    const months = weeksByMonth(weeksOf(['2026-10-15'], '2026-12-17'), day('2026-12-17'), 'en');

    expect(months.map(({ name }) => name)).toEqual(['December', 'November', 'October']);
    expect(months[1].weeks.flatMap(({ done }) => done.activities)).toEqual([]);
  });

  // AC-2
  it("writes the months in the app's language, with only another year's year", () => {
    expect(monthsOf(['2025-12-31'], '2026-01-08', 'pl').map(([name]) => name)).toEqual(['styczeń']);
    expect(monthsOf(['2025-12-24'], '2026-01-08', 'pl').map(([name]) => name)).toEqual(['styczeń', 'grudzień 2025']);
  });

  it('never has a month twice, over ten years', () => {
    const months = weeksByMonth(weeksOf(['2016-12-20'], '2026-12-17'), day('2026-12-17'), 'en');

    expect(months).toHaveLength(121);
    expect(new Set(months.map(({ key }) => key)).size).toBe(121);
  });
});

describe('drawnWeekCount', () => {
  // Weeks of Dec 14, 7, Nov 30, 23, 16, …; entries in the first, the fourth and the last.
  const weeks = weeksOf(['2026-12-16', '2026-11-25', '2026-03-03'], '2026-12-17');
  const countDownTo = (date: string) => drawnWeekCount(weeks, day(date));

  it('goes down to the asked week, and on to the next one with an entry', () => {
    expect(countDownTo('2026-12-14')).toBe(1);
    expect(countDownTo('2026-12-07')).toBe(4);
    expect(countDownTo('2026-11-23')).toBe(4);
    expect(countDownTo('2026-11-16')).toBe(weeks.length);
  });

  it('ends with the history, and starts with its first week', () => {
    expect(countDownTo('2020-01-06')).toBe(weeks.length);
    expect(drawnWeekCount(weeks, weeks[0].monday + 7 * dayMs)).toBe(1);
    expect(drawnWeekCount([], 0)).toBe(0);
  });
});
