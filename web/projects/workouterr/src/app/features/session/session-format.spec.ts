import { formatClock, fromDateTimeLocal, toDateTimeLocal } from './session-format';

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
