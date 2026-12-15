import { formatDaysAgo, formatDecimal, parseWeight } from './format';

describe('parseWeight', () => {
  it.each([
    ['40', 40],
    ['42.5', 42.5],
    ['42,5', 42.5],
    [' 1,25 ', 1.25],
  ])('reads %s as %d', (text, weight) => {
    expect(parseWeight(text)).toBe(weight);
  });

  it.each(['1.255', '-2', 'abc', '', '1.'])('rejects %s', (text) => {
    expect(parseWeight(text)).toBeNaN();
  });
});

describe('formatDecimal', () => {
  it.each([
    ['en', 1.25, '1.25'],
    ['pl', 1.25, '1,25'],
    ['en', 1000, '1000'],
    ['pl', 1000, '1000'],
    ['pl', 2.5, '2,5'],
  ])('writes %s %d as %s', (language, value, text) => {
    expect(formatDecimal(value, language)).toBe(text);
  });

  // A stepper writes its weight and reads its own text back on blur.
  it.each(['en', 'pl'])('writes weights that parseWeight reads back exactly in %s', (language) => {
    for (const weight of [0, 0.01, 1.25, 42.5, 999.99, 1000]) {
      expect(parseWeight(formatDecimal(weight, language))).toBe(weight);
    }
  });
});

describe('formatDaysAgo', () => {
  // 10:00 in Warsaw on Saturday 28 November 2026.
  const now = new Date('2026-11-28T09:00:00Z');

  it('says today for earlier the same day', () => {
    expect(formatDaysAgo('2026-11-28T06:00:00Z', 'Europe/Warsaw', now, 'en')).toBe('today');
  });

  it('counts days by the date where the session was done', () => {
    // 23:30 on 26 November in Warsaw is already 27 November in UTC, and still two days ago.
    expect(formatDaysAgo('2026-11-26T22:30:00Z', 'Europe/Warsaw', now, 'en')).toBe('2 days ago');
    expect(formatDaysAgo('2026-11-27T12:00:00Z', 'Europe/Warsaw', now, 'en')).toBe('yesterday');
  });

  it('counts whole weeks from 7 days', () => {
    expect(formatDaysAgo('2026-11-22T12:00:00Z', 'Europe/Warsaw', now, 'en')).toBe('6 days ago');
    expect(formatDaysAgo('2026-11-21T12:00:00Z', 'Europe/Warsaw', now, 'en')).toBe('last week');
    expect(formatDaysAgo('2026-11-06T12:00:00Z', 'Europe/Warsaw', now, 'en')).toBe('3 weeks ago');
  });
});
