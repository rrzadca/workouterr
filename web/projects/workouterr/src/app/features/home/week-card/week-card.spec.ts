import type { RecentSessionResponse } from '@workouterr/api-client';
import { currentWeek } from './week-card';

function finishedSession(id: string, startedAt: string, timeZone: string): RecentSessionResponse {
  return { id, startedAt, timeZone, finishedAt: startedAt, routineName: 'Push day', loggedSets: 3 };
}

describe('currentWeek', () => {
  // Midday, so it is the same date in every time zone the tests may run in: Thursday 17 December 2026.
  const thursday = new Date(2026, 11, 17, 12);
  const sessionsByDate = (week: ReturnType<typeof currentWeek>) =>
    week
      .filter((day) => day.sessions.length > 0)
      .map((day) => [day.dayOfMonth, day.sessions.map((session) => session.id)]);

  it('runs from Monday to Sunday, with today marked', () => {
    const week = currentWeek([], thursday, 'en');

    expect(week.map((day) => `${day.weekday} ${day.dayOfMonth}`)).toEqual([
      'Mon 14',
      'Tue 15',
      'Wed 16',
      'Thu 17',
      'Fri 18',
      'Sat 19',
      'Sun 20',
    ]);
    expect(week.filter((day) => day.isToday).map((day) => day.dayOfMonth)).toEqual(['17']);
    expect(sessionsByDate(week)).toEqual([]);
  });

  it('on a Sunday, still shows the week that began the Monday before, across a month', () => {
    const week = currentWeek([], new Date(2026, 10, 1, 12), 'en');

    expect(week.map((day) => day.dayOfMonth)).toEqual(['26', '27', '28', '29', '30', '31', '1']);
    expect(week[6].isToday).toBe(true);
  });

  it("puts each session on the date where it was done, a day's earliest first, and leaves last week's out", () => {
    const sessions = [
      // 00:30 on Tuesday in Warsaw is still Monday in UTC.
      finishedSession('tuesday', '2026-12-14T23:30:00Z', 'Europe/Warsaw'),
      // Twice on Wednesday.
      finishedSession('wednesday evening', '2026-12-16T17:00:00Z', 'Europe/Warsaw'),
      finishedSession('wednesday morning', '2026-12-16T07:00:00Z', 'Europe/Warsaw'),
      // Sunday evening in New York, already Monday in UTC.
      finishedSession('last sunday', '2026-12-14T01:00:00Z', 'America/New_York'),
    ];

    expect(sessionsByDate(currentWeek(sessions, thursday, 'en'))).toEqual([
      ['15', ['tuesday']],
      ['16', ['wednesday morning', 'wednesday evening']],
    ]);
  });
});
