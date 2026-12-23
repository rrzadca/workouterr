import { isoDate, mondayOf, monthTitle, weekTitle } from './week';

// Days as `localDay` gives them: midnight UTC of the date.
const date = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);

describe('mondayOf', () => {
  it("gives the day's own Monday, a Sunday's the one before, across a month", () => {
    expect(mondayOf(date(2026, 12, 17))).toBe(date(2026, 12, 14));
    expect(mondayOf(date(2026, 12, 14))).toBe(date(2026, 12, 14));
    expect(mondayOf(date(2026, 11, 1))).toBe(date(2026, 10, 26));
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

describe('monthTitle', () => {
  const today = date(2026, 12, 17);

  it('is null on the current month, else its name and year', () => {
    expect(monthTitle(date(2026, 12, 1), today, 'en')).toBeNull();
    expect(monthTitle(date(2026, 11, 1), today, 'en')).toBe('November 2026');
    expect(monthTitle(date(2026, 11, 1), today, 'pl')).toBe('listopad 2026');
    expect(monthTitle(date(2025, 12, 1), today, 'en')).toBe('December 2025');
  });
});

describe('isoDate', () => {
  it('writes the date alone', () => {
    expect(isoDate(date(2026, 3, 1))).toBe('2026-03-01');
  });
});
