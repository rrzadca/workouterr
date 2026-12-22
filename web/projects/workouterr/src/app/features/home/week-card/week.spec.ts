import { mondayOf, weekDays, weekRange, weekTitle, type WeekActivity, type WeekSession } from './week';

function finishedSession(id: string, startedAt: string, timeZone: string): WeekSession {
  return { id, startedAt, timeZone, finishedAt: startedAt, routineName: 'Push day' };
}

function activity(id: string, startedAt: string, localDate: string): WeekActivity {
  return {
    id,
    startedAt,
    localDate,
    name: 'Morning loop',
    sport: 'Ride',
    sportType: 'Ride',
    distanceMeters: 34709,
    movingTimeSeconds: 5548,
  };
}

// Days as `localDay` gives them: midnight UTC of the date.
const date = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);

describe('mondayOf', () => {
  it("gives the day's own Monday, a Sunday's the one before, across a month", () => {
    expect(mondayOf(date(2026, 12, 17))).toBe(date(2026, 12, 14));
    expect(mondayOf(date(2026, 12, 14))).toBe(date(2026, 12, 14));
    expect(mondayOf(date(2026, 11, 1))).toBe(date(2026, 10, 26));
  });
});

describe('weekDays', () => {
  const thursday = date(2026, 12, 17);
  const nothing = { sessions: [], activities: [] };
  const entriesByDate = (week: ReturnType<typeof weekDays>) =>
    week
      .filter((day) => day.entries.length > 0)
      .map((day) => [day.dayOfMonth, day.entries.map((entry) => entry.record.id)]);

  it('runs from Monday to Sunday, with today marked', () => {
    const week = weekDays(date(2026, 12, 14), nothing, thursday, 'en');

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
    expect(entriesByDate(week)).toEqual([]);
    expect(week.every((day) => day.mark === null)).toBe(true);
  });

  it('marks no day as today in another week, and runs across a month', () => {
    const week = weekDays(date(2026, 10, 26), nothing, thursday, 'en');

    expect(week.map((day) => day.dayOfMonth)).toEqual(['26', '27', '28', '29', '30', '31', '1']);
    expect(week.some((day) => day.isToday)).toBe(false);
  });

  it("puts each session on the date where it was done, a day's earliest first, and leaves other weeks' out", () => {
    const sessions = [
      // 00:30 on Tuesday in Warsaw is still Monday in UTC.
      finishedSession('tuesday', '2026-12-14T23:30:00Z', 'Europe/Warsaw'),
      // Twice on Wednesday.
      finishedSession('wednesday evening', '2026-12-16T17:00:00Z', 'Europe/Warsaw'),
      finishedSession('wednesday morning', '2026-12-16T07:00:00Z', 'Europe/Warsaw'),
      // Sunday evening in New York, already Monday in UTC.
      finishedSession('last sunday', '2026-12-14T01:00:00Z', 'America/New_York'),
    ];

    expect(entriesByDate(weekDays(date(2026, 12, 14), { sessions, activities: [] }, thursday, 'en'))).toEqual([
      ['15', ['tuesday']],
      ['16', ['wednesday morning', 'wednesday evening']],
    ]);
  });

  it('puts each activity on its stored local date, among the sessions in start order, and marks a day by its session first', () => {
    const sessions = [finishedSession('gym at noon', '2026-12-16T11:00:00Z', 'Europe/Warsaw')];
    const activities = [
      activity('evening walk', '2026-12-16T18:00:00Z', '2026-12-16'),
      activity('morning ride', '2026-12-16T07:00:00Z', '2026-12-16'),
      // 23:30 on Friday where it was done, already Saturday in UTC.
      activity('friday night', '2026-12-19T04:30:00Z', '2026-12-18'),
      activity('next monday', '2026-12-20T23:30:00Z', '2026-12-21'),
    ];

    const week = weekDays(date(2026, 12, 14), { sessions, activities }, thursday, 'en');

    expect(entriesByDate(week)).toEqual([
      ['16', ['morning ride', 'gym at noon', 'evening walk']],
      ['18', ['friday night']],
    ]);
    expect(week.map((day) => day.mark)).toEqual([null, null, 'session', null, 'activity', null, null]);
  });
});

describe('weekTitle', () => {
  const today = date(2026, 12, 17);
  const titles = (monday: number) => [weekTitle(monday, today, 'en'), weekTitle(monday, today, 'pl')];
  // English sets the dash between thin spaces (U+2009); Polish sets it closed up.
  const englishRange = (start: string, end: string) => `${start}\u2009–\u2009${end}`;

  it('is null on the current week, which the card calls "This week"', () => {
    expect(titles(date(2026, 12, 14))).toEqual([null, null]);
  });

  it('writes a week within a month', () => {
    expect(titles(date(2026, 12, 7))).toEqual([englishRange('Dec 7', '13'), '7–13 gru']);
  });

  it('writes a week across two months', () => {
    expect(titles(date(2026, 11, 30))).toEqual([englishRange('Nov 30', 'Dec 6'), '30 lis–6 gru']);
  });

  it('adds the years to a week across two years', () => {
    expect(titles(date(2025, 12, 29))).toEqual([englishRange('Dec 29, 2025', 'Jan 4, 2026'), '29 gru 2025–4 sty 2026']);
  });

  it('adds the year to a week of an earlier year', () => {
    expect(titles(date(2025, 12, 15))).toEqual([englishRange('Dec 15', '21, 2025'), '15–21 gru 2025']);
  });
});

describe('weekRange', () => {
  it("gives the week's Monday and Sunday as ISO dates", () => {
    expect(weekRange(date(2026, 12, 28))).toEqual({ from: '2026-12-28', to: '2027-01-03' });
  });
});
