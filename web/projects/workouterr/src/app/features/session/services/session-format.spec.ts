import english from '../../../../../public/i18n/en.json';
import polish from '../../../../../public/i18n/pl.json';
import {
  formatClock,
  formatLoggedSets,
  formatSet,
  formatTarget,
  fromDateTimeLocal,
  toDateTimeLocal,
  type ValueFormat,
} from './session-format';

const translations = { en: english, pl: polish };

// A weight and time exercise's format, with the words of the language's translation file.
function weightTimeFormat(language: 'en' | 'pl', perSide = false): ValueFormat {
  return {
    metrics: 'WEIGHT_TIME',
    perSide,
    language,
    translate: (key, params) => {
      const text = key
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], translations[language]);
      return String(text).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params[name]));
    },
  };
}

const farmersWalk = (weight: number, timeSeconds: number) => ({ weight, reps: null, timeSeconds });

describe('weight and time values', () => {
  it.each([
    ['en', '32 kg × 45 s', '3 × 45 s @ 32 kg', '45 s · 45 s · 40 s @ 32 kg', '32.5 kg × 1:30'],
    ['pl', '32 kg × 45 s', '3 × 45 s @ 32 kg', '45 s · 45 s · 40 s @ 32 kg', '32,5 kg × 1:30'],
  ] as const)('read as in the scope in %s', (language, set, target, logged, fromAMinute) => {
    const format = weightTimeFormat(language);

    expect(formatSet(farmersWalk(32, 45), format)).toBe(set);
    expect(formatTarget(3, farmersWalk(32, 45), format)).toBe(target);
    expect(formatLoggedSets([farmersWalk(32, 45), farmersWalk(32, 45), farmersWalk(32, 40)], format)).toBe(logged);
    expect(formatSet(farmersWalk(32.5, 90), format)).toBe(fromAMinute);
  });

  it('read a set alone as a set', () => {
    expect(formatLoggedSets([farmersWalk(32, 45)], weightTimeFormat('en'))).toBe('32 kg × 45 s');
    expect(
      formatLoggedSets([{ weight: 40, reps: 10, timeSeconds: null }], {
        ...weightTimeFormat('pl'),
        metrics: 'WEIGHT_REPS',
      }),
    ).toBe('40 kg × 10');
  });

  it.each([
    ['en', '32 × 45 s · 34.5 × 40 s kg', '16 kg × 45 s/side'],
    ['pl', '32 × 45 s · 34,5 × 40 s kg', '16 kg × 45 s/stronę'],
  ] as const)('write each set’s weight when it changed, and per side, in %s', (language, mixed, perSide) => {
    expect(formatLoggedSets([farmersWalk(32, 45), farmersWalk(34.5, 40)], weightTimeFormat(language))).toBe(mixed);
    expect(formatSet(farmersWalk(16, 45), weightTimeFormat(language, true))).toBe(perSide);
  });
});

describe('formatClock', () => {
  it('writes the elapsed time as hours, minutes and seconds', () => {
    expect(formatClock(0)).toBe('0:00:00');
    expect(formatClock(42 * 60_000 + 5_999)).toBe('0:42:05');
    expect(formatClock(72 * 60_000)).toBe('1:12:00');
    expect(formatClock(-1_000)).toBe('0:00:00');
  });
});

describe('datetime-local values', () => {
  it('go to and from an ISO moment in the device time zone, to the minute', () => {
    const local = toDateTimeLocal('2026-11-28T17:05:30.000Z');

    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(fromDateTimeLocal(local)).toBe('2026-11-28T17:05:00.000Z');
    expect(fromDateTimeLocal('')).toBeNull();
    expect(fromDateTimeLocal('not a time')).toBeNull();
  });
});
