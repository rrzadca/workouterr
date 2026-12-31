import { dayFormat, dayMs, isoDate, mondayOf } from '../../core/utils/week';
import type { WeekActivity, WeekDone, WeekSession } from '../week/week';
import type { HistoryEntry } from './history-entries';

// The history as weeks (project scope, Session tracking → Session history): every week from the current one back to the
// first entry's, and the months they stand under.

export interface HistoryWeek {
  readonly monday: number;
  readonly done: WeekDone;
}

// Latest first, without gaps. Each week holds only its own entries, so drawing one never looks through the whole
// history. An entry recorded in a time zone ahead of this device's can be in the week after the current one: the list
// then starts there. None without entries, which come latest first (`historyEntries`).
export function historyWeeks(entries: readonly HistoryEntry[], today: number): HistoryWeek[] {
  const latest = entries.at(0);
  const first = entries.at(-1);
  if (!latest || !first) {
    return [];
  }
  const doneByMonday = new Map<number, { sessions: WeekSession[]; activities: WeekActivity[] }>();
  for (const { day, kind, record } of entries) {
    const monday = mondayOf(day);
    const done = doneByMonday.get(monday) ?? { sessions: [], activities: [] };
    doneByMonday.set(monday, done);
    if (kind === 'session') {
      done.sessions.push(record);
    } else {
      done.activities.push(record);
    }
  }
  const weeks: HistoryWeek[] = [];
  const lastMonday = mondayOf(first.day);
  for (let monday = Math.max(mondayOf(today), mondayOf(latest.day)); monday >= lastMonday; monday -= 7 * dayMs) {
    weeks.push({ monday, done: doneByMonday.get(monday) ?? { sessions: [], activities: [] } });
  }
  return weeks;
}

// How many of the weeks to draw so that the one starting on `downTo` is among them. Always down to a week with an entry:
// the last entry drawn then stands at the end of the list, so the next weeks are drawn before Tab, or a scroll, needs
// them, however long a gap follows.
export function drawnWeekCount(weeks: readonly HistoryWeek[], downTo: number) {
  const last = weeks.findIndex(({ monday, done }) => monday <= downTo && hasEntries(done));
  return last < 0 ? weeks.length : last + 1;
}

function hasEntries({ sessions, activities }: WeekDone) {
  return sessions.length > 0 || activities.length > 0;
}

export interface HistoryMonth {
  readonly key: string;
  readonly name: string;
  readonly weeks: readonly HistoryWeek[];
}

// The weeks under their months, in their order. A week across two months stands whole under the one with most of its
// days, which is its Thursday's. The name has the year when it isn't today's ("November", "November 2025").
export function weeksByMonth(weeks: readonly HistoryWeek[], today: number, language: string): HistoryMonth[] {
  const thisYear = new Date(today).getUTCFullYear();
  const months: { key: string; name: string; weeks: HistoryWeek[] }[] = [];
  for (const week of weeks) {
    const thursday = week.monday + 3 * dayMs;
    const key = isoDate(thursday).slice(0, 7);
    const last = months.at(-1);
    if (last?.key === key) {
      last.weeks.push(week);
      continue;
    }
    const isThisYear = new Date(thursday).getUTCFullYear() === thisYear;
    const name = dayFormat(language, { month: 'long', ...(isThisYear ? {} : { year: 'numeric' }) }).format(thursday);
    months.push({ key, name, weeks: [week] });
  }
  return months;
}
