import type {
  ExerciseResponse,
  ProgressionMark,
  SessionExerciseKind,
  SessionExerciseResponse,
  SessionSummaryResponse,
  TrackedMetrics,
} from '@workouterr/api-client';
import { formatDecimal } from '../../core/utils/format';
import { pluralKey } from '../../core/utils/plural';
import { formatSet, formatTarget } from '../session/services/session-format';
import { targetOf, type SetValues } from '../session/services/session-changes';

// How the history page shows past sessions (docs/design/screens/HistoryScreen.jsx). Every date is the session's own:
// on the clock of the time zone it was done in, wherever the device is now.

export interface MonthGroup {
  readonly label: string;
  readonly sessions: readonly SessionSummaryResponse[];
}

// The sessions under the month each was done in ("November 2026"), keeping the list's order (latest first).
export function byMonth(sessions: readonly SessionSummaryResponse[], language: string): MonthGroup[] {
  const groups: { label: string; sessions: SessionSummaryResponse[] }[] = [];
  for (const session of sessions) {
    const label = new Intl.DateTimeFormat(language, {
      month: 'long',
      year: 'numeric',
      timeZone: session.timeZone,
    }).format(new Date(session.startedAt));
    const last = groups.at(-1);
    if (last?.label === label) {
      last.sessions.push(session);
    } else {
      groups.push({ label, sessions: [session] });
    }
  }
  return groups;
}

// The session's start as the language writes it in the style, on its own clock ("Saturday, 28 November 2026").
export function sessionDate(
  session: Pick<SessionSummaryResponse, 'startedAt' | 'timeZone'>,
  language: string,
  style: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat(language, { ...style, timeZone: session.timeZone }).format(
    new Date(session.startedAt),
  );
}

// The list row's line under the date: duration, logged sets and, with any weight, the weight lifted
// (`1 h 12 min · 18 sets · 4 520 kg`).
export function sessionStats(session: SessionSummaryResponse, format: ExerciseViewFormat) {
  const parts = [formatDuration(session, format), formatLoggedSets(session, format)];
  if (session.weightLifted > 0) {
    parts.push(
      format.translate('history.weightLifted', { value: formatDecimal(session.weightLifted, format.language) }),
    );
  }
  return parts.join(' · ');
}

// `1 h 12 min`, or `45 min` below an hour.
export function formatDuration(
  session: Pick<SessionSummaryResponse, 'startedAt' | 'finishedAt'>,
  format: ExerciseViewFormat,
) {
  return writeDuration(durationOf(session.startedAt, session.finishedAt), format);
}

// A duration in seconds, written like a session's (an activity's moving time in the start page's week).
export function formatDurationSeconds(seconds: number, format: ExerciseViewFormat) {
  return writeDuration(hoursAndMinutes(seconds), format);
}

function writeDuration(duration: ReturnType<typeof hoursAndMinutes>, format: ExerciseViewFormat) {
  return format.translate(duration.hours > 0 ? 'history.duration.hoursMinutes' : 'history.duration.minutes', duration);
}

// "18 sets", in the language's plural form.
export function formatLoggedSets(
  { loggedSets }: Pick<SessionSummaryResponse, 'loggedSets'>,
  format: ExerciseViewFormat,
) {
  return format.translate(pluralKey('history.setCount', loggedSets, format.language), { count: loggedSets });
}

// The list's date tile: the day of the month and the short weekday ("28", "Sat").
export function dayTile(startedAt: string, timeZone: string, language: string) {
  const date = new Date(startedAt);
  return {
    day: new Intl.DateTimeFormat(language, { day: 'numeric', timeZone }).format(date),
    weekday: new Intl.DateTimeFormat(language, { weekday: 'short', timeZone }).format(date),
  };
}

// Finish − start in whole minutes, as hours and minutes (`1 h 12 min`); the caller words it.
export function durationOf(startedAt: string, finishedAt: string) {
  return hoursAndMinutes((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000);
}

function hoursAndMinutes(seconds: number) {
  const minutes = Math.max(0, Math.round(seconds / 60));
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

// One exercise of a past session as the detail shows it. Only logged sets count: the others were left out when the
// session finished. Without one, the exercise wasn't done (skipped, or the session ended first), and its target and
// mark meant nothing.
export interface ExerciseView {
  readonly id: string;
  readonly name: string;
  readonly kind: SessionExerciseKind;
  readonly skipped: boolean;
  // A routine entry's mark for the next session; null for a swapped or extra exercise, or one not done.
  readonly mark: ProgressionMark | null;
  // `3 × 10 @ 40 kg`, for the sets the session had.
  readonly target: string | null;
  readonly sets: readonly { readonly id: string; readonly text: string; readonly metTarget: boolean }[];
  readonly note: string | null;
}

// The detail's badge for each mark.
export const markBadges: Record<ProgressionMark, { readonly icon: string; readonly variant: 'primary' | 'neutral' }> = {
  INCREASE: { icon: 'arrow-up', variant: 'primary' },
  DECREASE: { icon: 'arrow-down', variant: 'neutral' },
  KEEP: { icon: 'equal', variant: 'neutral' },
};

export interface ExerciseViewFormat {
  readonly language: string;
  readonly translate: (key: string, params: Record<string, unknown>) => string;
}

export function exerciseView(
  exercise: SessionExerciseResponse,
  details: ExerciseResponse | undefined,
  format: ExerciseViewFormat,
): ExerciseView {
  const metrics = details?.metrics ?? metricsOf(exercise);
  const valueFormat = { metrics, perSide: details?.perSide ?? false, ...format };
  const logged = exercise.sets.filter((set) => set.loggedAt !== null);
  const target = targetOf(exercise);
  const hasTarget = target.weight !== null || target.reps !== null || target.timeSeconds !== null;
  return {
    id: exercise.id,
    name: exercise.exerciseName,
    kind: exercise.kind,
    skipped: logged.length === 0,
    mark: exercise.kind === 'ROUTINE' && logged.length > 0 ? (exercise.mark ?? 'KEEP') : null,
    target: hasTarget ? formatTarget(exercise.sets.length, target, valueFormat) : null,
    sets: logged.map((set) => ({
      id: set.id,
      text: formatSet(set, valueFormat),
      metTarget: !hasTarget || meetsTarget(set, target, metrics),
    })),
    note: exercise.note,
  };
}

// Every tracked metric at least the target's (the pre-select rule's test, in the domain library): only compared, never
// computed, so plain numbers are exact enough.
export function meetsTarget(set: SetValues, target: SetValues, metrics: TrackedMetrics) {
  const atLeast = (value: number | null | undefined, wanted: number | null | undefined) =>
    (value ?? 0) >= (wanted ?? 0);
  switch (metrics) {
    case 'WEIGHT_REPS':
      return atLeast(set.weight, target.weight) && atLeast(set.reps, target.reps);
    case 'REPS':
      return atLeast(set.reps, target.reps);
    case 'TIME':
      return atLeast(set.timeSeconds, target.timeSeconds);
    case 'WEIGHT_TIME':
      return atLeast(set.weight, target.weight) && atLeast(set.timeSeconds, target.timeSeconds);
  }
}

// The metrics an exercise's values hold: what the page and the editor fall back on when the exercise isn't in the
// loaded list (exercises are never deleted, so only a list loaded before a new one was made).
export function metricsOf(exercise: SessionExerciseResponse): TrackedMetrics {
  const values = [targetOf(exercise), ...exercise.sets];
  const hasWeight = values.some((value) => value.weight !== null && value.weight !== undefined);
  const hasTime = values.some((value) => value.timeSeconds !== null && value.timeSeconds !== undefined);
  if (hasWeight) {
    return hasTime ? 'WEIGHT_TIME' : 'WEIGHT_REPS';
  }
  return hasTime ? 'TIME' : 'REPS';
}
