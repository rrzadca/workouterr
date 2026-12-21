import {
  formatClock,
  formatLoggedSets,
  formatSet,
  formatTarget,
  fromDateTimeLocal,
  toDateTimeLocal,
} from './session-format';
import { valueFormatFor } from './session-format.testing';

const weightTimeSet = (weight: number, timeSeconds: number) => ({ weight, reps: null, timeSeconds });

describe('weight and time values', () => {
  it.each([
    ['en', '32 kg × 45 s', '3 × 45 s @ 32 kg', '45 s · 45 s · 40 s @ 32 kg', '32.5 kg × 1:30'],
    ['pl', '32 kg × 45 s', '3 × 45 s @ 32 kg', '45 s · 45 s · 40 s @ 32 kg', '32,5 kg × 1:30'],
  ] as const)(
    'write the set, the target and the logged sets in %s, with minutes from a minute up',
    (language, set, target, logged, fromAMinute) => {
      const format = valueFormatFor('WEIGHT_TIME', { language });

      expect(formatSet(weightTimeSet(32, 45), format)).toBe(set);
      expect(formatTarget(3, weightTimeSet(32, 45), format)).toBe(target);
      expect(formatLoggedSets([weightTimeSet(32, 45), weightTimeSet(32, 45), weightTimeSet(32, 40)], format)).toBe(
        logged,
      );
      expect(formatSet(weightTimeSet(32.5, 90), format)).toBe(fromAMinute);
    },
  );

  it('read a set alone as a set', () => {
    expect(formatLoggedSets([weightTimeSet(32, 45)], valueFormatFor('WEIGHT_TIME'))).toBe('32 kg × 45 s');
    expect(
      formatLoggedSets(
        [{ weight: 40, reps: 10, timeSeconds: null }],
        valueFormatFor('WEIGHT_REPS', { language: 'pl' }),
      ),
    ).toBe('40 kg × 10');
  });

  it.each([
    ['en', '32 × 45 s · 34.5 × 40 s kg', '16 kg × 45 s/side'],
    ['pl', '32 × 45 s · 34,5 × 40 s kg', '16 kg × 45 s/stronę'],
  ] as const)('write each set’s weight when it changed, and per side, in %s', (language, mixed, perSide) => {
    expect(
      formatLoggedSets([weightTimeSet(32, 45), weightTimeSet(34.5, 40)], valueFormatFor('WEIGHT_TIME', { language })),
    ).toBe(mixed);
    expect(formatSet(weightTimeSet(16, 45), valueFormatFor('WEIGHT_TIME', { perSide: true, language }))).toBe(perSide);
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
