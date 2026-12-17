import { fromZonedDateTimeLocal, toZonedDateTimeLocal } from './zoned-time';

describe('zoned time', () => {
  it('shows a moment on the clock of its own time zone', () => {
    expect(toZonedDateTimeLocal('2026-11-28T17:05:30Z', 'Europe/Warsaw')).toBe('2026-11-28T18:05');
    expect(toZonedDateTimeLocal('2026-07-01T17:05:00Z', 'Europe/Warsaw')).toBe('2026-07-01T19:05');
    expect(toZonedDateTimeLocal('2026-11-28T23:30:00Z', 'America/New_York')).toBe('2026-11-28T18:30');
    // Past midnight UTC, still the evening before in New York.
    expect(toZonedDateTimeLocal('2026-11-29T01:00:00Z', 'America/New_York')).toBe('2026-11-28T20:00');
  });

  it('reads a wall-clock time in the time zone back as the moment', () => {
    expect(fromZonedDateTimeLocal('2026-11-28T18:05', 'Europe/Warsaw')).toBe('2026-11-28T17:05:00.000Z');
    expect(fromZonedDateTimeLocal('2026-07-01T19:05', 'Europe/Warsaw')).toBe('2026-07-01T17:05:00.000Z');
    expect(fromZonedDateTimeLocal('2026-11-28T18:30', 'America/New_York')).toBe('2026-11-28T23:30:00.000Z');
    expect(fromZonedDateTimeLocal('2026-11-28T18:30', 'UTC')).toBe('2026-11-28T18:30:00.000Z');
  });

  it('reads times on both sides of a daylight saving change', () => {
    // Warsaw moves from +01:00 to +02:00 at 02:00 on 29 March 2026.
    expect(fromZonedDateTimeLocal('2026-03-29T01:30', 'Europe/Warsaw')).toBe('2026-03-29T00:30:00.000Z');
    expect(fromZonedDateTimeLocal('2026-03-29T03:30', 'Europe/Warsaw')).toBe('2026-03-29T01:30:00.000Z');
    // And back at 03:00 on 25 October.
    expect(fromZonedDateTimeLocal('2026-10-25T01:30', 'Europe/Warsaw')).toBe('2026-10-24T23:30:00.000Z');
    expect(fromZonedDateTimeLocal('2026-10-25T04:30', 'Europe/Warsaw')).toBe('2026-10-25T03:30:00.000Z');
  });

  it('round-trips every value it writes', () => {
    for (const iso of ['2026-01-01T00:00:00.000Z', '2026-03-29T00:59:00.000Z', '2026-10-25T05:15:00.000Z']) {
      for (const zone of ['Europe/Warsaw', 'America/New_York', 'Asia/Kolkata']) {
        expect(fromZonedDateTimeLocal(toZonedDateTimeLocal(iso, zone), zone)).toBe(iso);
      }
    }
  });

  it("refuses what isn't a datetime-local value", () => {
    expect(fromZonedDateTimeLocal('', 'Europe/Warsaw')).toBeNull();
    expect(fromZonedDateTimeLocal('2026-11-28', 'Europe/Warsaw')).toBeNull();
    expect(fromZonedDateTimeLocal('yesterday', 'Europe/Warsaw')).toBeNull();
  });
});
