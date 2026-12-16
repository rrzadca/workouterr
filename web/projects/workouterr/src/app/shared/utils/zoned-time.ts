// Moments as a `datetime-local` field shows them, in a given IANA time zone rather than the device's: a past session
// is shown and edited on the clock where it was done (project scope, Session tracking: dated in its time zone).

// The moment's wall-clock time in the zone, to the minute: `2026-11-28T18:05`.
export function toZonedDateTimeLocal(iso: string, timeZone: string) {
  const fields = wallClock(Date.parse(iso), timeZone);
  const padTwoDigits = (value: number) => String(value).padStart(2, '0');
  return (
    `${fields.year}-${padTwoDigits(fields.month)}-${padTwoDigits(fields.day)}` +
    `T${padTwoDigits(fields.hour)}:${padTwoDigits(fields.minute)}`
  );
}

// A `datetime-local` value read as a wall-clock time in the zone, as an ISO moment; null when it can't be read. A time
// that the zone skips (the hour lost to daylight saving) lands an hour later; one it repeats is read as its second time.
export function fromZonedDateTimeLocal(text: string, timeZone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text);
  if (!match) {
    return null;
  }
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  if (Number.isNaN(asUtc)) {
    return null;
  }
  // The zone's offset at a first guess, then at the moment that guess gives: right on both sides of a change.
  const firstGuess = asUtc - offsetAt(asUtc, timeZone);
  return new Date(asUtc - offsetAt(firstGuess, timeZone)).toISOString();
}

// How far the zone's clock is ahead of UTC at the moment, in milliseconds.
function offsetAt(moment: number, timeZone: string) {
  const fields = wallClock(moment, timeZone);
  const wallAsUtc = Date.UTC(fields.year, fields.month - 1, fields.day, fields.hour, fields.minute, fields.second);
  return wallAsUtc - Math.floor(moment / 1000) * 1000;
}

function wallClock(moment: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  })
    .formatToParts(new Date(moment))
    .reduce<Record<string, number>>((values, part) => ({ ...values, [part.type]: Number(part.value) }), {});
  return {
    year: parts['year'],
    month: parts['month'],
    day: parts['day'],
    hour: parts['hour'],
    minute: parts['minute'],
    second: parts['second'],
  };
}
