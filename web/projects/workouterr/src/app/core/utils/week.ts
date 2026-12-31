// Weeks as the whole app counts them, Monday to Sunday in every language: the start page's week card and the Measures
// page.
//
// Days here are what `localDay` gives: midnight UTC of a calendar date, so two dates are a whole number of days apart.
// They are written in UTC for that reason.
export const dayMs = 86_400_000;

const dateFormats = new Map<string, Intl.DateTimeFormat>();

// The language's format of that style for days as they are here, made once: making one is slow, and the history writes
// thousands of dates.
export function dayFormat(language: string, style: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify([language, style]);
  let format = dateFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(language, { ...style, timeZone: 'UTC' });
    dateFormats.set(key, format);
  }
  return format;
}

// The Monday of the day's week: weeks run Monday to Sunday in every language.
export function mondayOf(day: number) {
  const daysSinceMonday = (new Date(day).getUTCDay() + 6) % 7;
  return day - daysSinceMonday * dayMs;
}

// The title of the week starting on `monday`: null on the current week (its card says "This week"), else its
// range in the language's own form ("Nov 30 – Dec 6", "30 lis–6 gru"), with the year when the week isn't wholly in
// today's.
export function weekTitle(monday: number, today: number, language: string) {
  if (monday === mondayOf(today)) {
    return null;
  }
  const sunday = monday + 6 * dayMs;
  const year = new Date(today).getUTCFullYear();
  const inThisYear = new Date(monday).getUTCFullYear() === year && new Date(sunday).getUTCFullYear() === year;
  return dayFormat(language, {
    day: 'numeric',
    month: 'short',
    ...(inThisYear ? {} : { year: 'numeric' }),
  }).formatRange(monday, sunday);
}

// The title of the month starting on `firstDay`: null on the current month (its card says "This month"), else its name
// and year ("November 2026", "listopad 2026").
export function monthTitle(firstDay: number, today: number, language: string) {
  const monthOf = (day: number) => isoDate(day).slice(0, 7);
  return monthOf(firstDay) === monthOf(today)
    ? null
    : new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(firstDay);
}

// The day as the API takes and gives dates: `2026-12-22`.
export function isoDate(day: number) {
  return new Date(day).toISOString().slice(0, 10);
}

// A date as the API gives it (`2026-12-16`), as the page writes it: "Dec 16", "16 gru", with the year when it isn't
// today's.
export function formatIsoDate(date: string, today: number, language: string) {
  // A date alone is read as midnight UTC, and written in UTC for that reason.
  const day = new Date(date);
  return new Intl.DateTimeFormat(language, {
    day: 'numeric',
    month: 'short',
    ...(day.getUTCFullYear() === new Date(today).getUTCFullYear() ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(day);
}
