import type { ActivityDetailsResponse, ActivitySummaryResponse } from '@workouterr/api-client';
import { formatDecimal, formatGroupedDecimal } from '../../core/utils/format';
import { formatDurationSeconds, type ExerciseViewFormat } from '../history/history-format';
import { sportOf } from './sports';

// How the week card and the history write a stored activity (project scope, Strava → Activities in the week, Activities
// in the history).

// `34.7 km`: at most one decimal, and at least 0.1, so a short walk never reads "0 km". Null without a distance; the
// archive writes 0 for a sport that has none (weight training).
export function formatDistance(meters: number | null, format: ExerciseViewFormat) {
  if (!meters) {
    return null;
  }
  return formatKilometers(Math.max(1, Math.round(meters / 100)) / 10, format);
}

// Kilometres already rounded, as the distance charts get them, 0 included.
export function formatKilometers(kilometers: number, format: Pick<ExerciseViewFormat, 'language' | 'translate'>) {
  return format.translate('activities.distance', { value: formatDecimal(kilometers, format.language) });
}

// The same with thousands separated (`1,234.5 km`), for the large totals: the "This year" card's, and the one in the header of
// "Bike distances".
export function formatGroupedKilometers(
  kilometers: number,
  format: Pick<ExerciseViewFormat, 'language' | 'translate'>,
) {
  return format.translate('activities.distance', { value: formatGroupedDecimal(kilometers, format.language) });
}

// `1 h 32 min`, like a session's duration (the elapsed time too). Null without a time, or with one that would read
// "0 min".
export function formatMovingTime(seconds: number | null, format: ExerciseViewFormat) {
  return seconds === null || Math.round(seconds / 60) === 0 ? null : formatDurationSeconds(seconds, format);
}

// A row of the history: the activity's name as written on Strava or Garmin beside its sport's icon, then its sport,
// distance and moving time, without what it lacks. The week card writes less (`entryView` in `week-card.ts`).
export function activityView(
  activity: Pick<ActivitySummaryResponse, 'name' | 'sport' | 'sportType' | 'distanceMeters' | 'movingTimeSeconds'>,
  format: ExerciseViewFormat,
) {
  const sport = sportOf(activity, format.translate);
  return {
    icon: sport.icon,
    title: activity.name,
    details: [
      sport.name,
      formatDistance(activity.distanceMeters, format),
      formatMovingTime(activity.movingTimeSeconds, format),
    ].filter((detail) => detail !== null),
  };
}

// A whole number with its unit, if it has one (`235 m`, `8438` steps). Null without a value, or with one that would read 0.
function formatWhole(key: string, value: number | null | undefined, format: ExerciseViewFormat) {
  const whole = Math.round(value ?? 0);
  return whole > 0 ? format.translate(key, { value: formatDecimal(whole, format.language) }) : null;
}

export interface ActivityValue {
  readonly label: string;
  readonly text: string;
}

// The values of an activity's card, each with its label, without those that are missing or would read 0: the archive
// writes 0 for a value the sport doesn't have.
export function activityValues(activity: ActivityDetailsResponse, format: ExerciseViewFormat): ActivityValue[] {
  const texts = {
    distance: formatDistance(activity.distanceMeters, format),
    movingTime: formatMovingTime(activity.movingTimeSeconds, format),
    elapsedTime: formatMovingTime(activity.elapsedTimeSeconds, format),
    steps: formatWhole('activities.steps', activity.steps, format),
    elevationGain: formatWhole('activities.elevationGain', activity.elevationGainMeters, format),
    averageHeartRate: formatWhole('activities.heartRate', activity.averageHeartRate, format),
    maxHeartRate: formatWhole('activities.heartRate', activity.maxHeartRate, format),
    calories: formatWhole('activities.calories', activity.calories, format),
  };
  return Object.entries(texts).flatMap(([name, text]) =>
    text === null ? [] : [{ label: format.translate(`activities.labels.${name}`, {}), text }],
  );
}
