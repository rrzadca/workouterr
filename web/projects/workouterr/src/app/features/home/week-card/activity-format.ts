import type { ActivitySummaryResponse } from '@workouterr/api-client';
import { formatDecimal } from '../../../core/utils/format';
import { formatDurationSeconds, type ExerciseViewFormat } from '../../history/history-format';
import { sportOf } from './sports';

// How the week card writes a stored activity (project scope, Strava → Activities in the week).

// `34.7 km`: at most one decimal, and at least 0.1, so a short walk never reads "0 km". Null without a distance; the
// archive writes 0 for a sport that has none (weight training).
export function formatDistance(meters: number | null, format: ExerciseViewFormat) {
  if (!meters) {
    return null;
  }
  const kilometers = Math.max(1, Math.round(meters / 100)) / 10;
  return format.translate('home.week.distance', { value: formatDecimal(kilometers, format.language) });
}

// `1 h 32 min`, like a session's duration. Null without a moving time, or with one that would read "0 min".
export function formatMovingTime(seconds: number | null, format: ExerciseViewFormat) {
  return seconds === null || Math.round(seconds / 60) === 0 ? null : formatDurationSeconds(seconds, format);
}

// The activity's name as written on Strava under its sport's icon, then its sport, distance and moving time, without
// what it lacks.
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
