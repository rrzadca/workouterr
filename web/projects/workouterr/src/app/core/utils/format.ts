// How the app writes numbers and durations. Weights and steps are exact to 2 decimals (the API's limit), so a
// number never shows more than 2; the language picks the separator (2.5 in English, 2,5 in Polish). No thousands
// separator: a stepper reads its own text back, and `1,000` (English for 1000 kg, the limit) would read as a decimal.
export function formatDecimal(value: number, language: string) {
  return new Intl.NumberFormat(language, { maximumFractionDigits: 2, useGrouping: false }).format(value);
}

// The same with the language's thousands separator (`12,450`, `12 450`; Polish writes one from five digits on). Only for
// numbers nobody edits, as `formatDecimal` says.
export function formatGroupedDecimal(value: number, language: string) {
  return new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(value);
}

// `45 s` below a minute, `1:30` from a minute up (project scope, Routines → Limits).
export function formatSeconds(seconds: number) {
  if (seconds < 60) {
    return `${seconds} s`;
  }
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// A countdown, always `m:ss` (`0:45`, `1:30`), so its width doesn't jump at a minute.
export function formatClock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

// A typed decimal, with either a point or a comma (the iPad's Polish keyboard has only the comma). NaN for anything
// else, which the zod schema then rejects like any other bad number.
export function parseDecimal(text: string) {
  const normalised = text.trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(normalised) ? Number(normalised) : Number.NaN;
}

// A typed whole number; NaN for anything else (a sign, a decimal, a letter).
export function parseWholeNumber(text: string) {
  const trimmed = text.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

// A typed duration, as the app writes it (`1:30`) or as whole seconds (`90`, `45 s`); NaN for anything else.
export function parseSeconds(text: string) {
  const trimmed = text.trim().replace(/\s*s$/, '');
  const minutesAndSeconds = /^(\d+):([0-5]\d)$/.exec(trimmed);
  if (minutesAndSeconds) {
    return Number(minutesAndSeconds[1]) * 60 + Number(minutesAndSeconds[2]);
  }
  return parseWholeNumber(trimmed);
}

// A typed weight: a decimal (point or comma) with at most 2 places, the API's limit; NaN for anything else, so a value
// that would have to be rounded is never saved as something else.
export function parseWeight(text: string) {
  return /^\d+([.,]\d{1,2})?$/.test(text.trim()) ? parseDecimal(text) : Number.NaN;
}

// How long ago a moment was, by calendar days: its date where it happened (its time zone) against today's date on this
// device. "today", "yesterday" and "6 days ago" up to a week, then whole weeks ("last week", "3 weeks ago").
export function formatDaysAgo(moment: string, timeZone: string, now: Date, language: string) {
  const days = Math.round((localDay(now) - localDay(new Date(moment), timeZone)) / 86_400_000);
  const relative = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  return days < 7 ? relative.format(-Math.max(0, days), 'day') : relative.format(-Math.floor(days / 7), 'week');
}

// Midnight UTC of the moment's calendar date in the time zone (this device's when none is given), so two dates are a
// whole number of days apart whatever the zones and daylight saving.
export function localDay(moment: Date, timeZone?: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(moment)
    .reduce<Record<string, number>>((values, part) => ({ ...values, [part.type]: Number(part.value) }), {});
  return Date.UTC(parts['year'], parts['month'] - 1, parts['day']);
}
