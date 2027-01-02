import type { ActivityDetailsResponse } from '@workouterr/api-client';
import { formatClock, formatDecimal, formatGroupedDecimal } from '../../core/utils/format';
import { formatDurationSeconds, type ExerciseViewFormat } from '../history/history-format';

// How a week's row and the details dialog write a stored activity (project scope, Strava → Activities in the week,
// Activities in the history).

export type TextFormat = Pick<ExerciseViewFormat, 'language' | 'translate'>;

// The start on the activity's own clock, which has no zone to show: read and written in UTC, it stays as it is.
export function activityDate(
  { localDate, localStartTime }: Pick<ActivityDetailsResponse, 'localDate' | 'localStartTime'>,
  language: string,
  style: Intl.DateTimeFormatOptions,
) {
  const start = Date.parse(`${localDate}T${localStartTime.slice(0, 8)}Z`);
  return new Intl.DateTimeFormat(language, { ...style, timeZone: 'UTC' }).format(start);
}

// `34.7 km`: at most one decimal, and at least 0.1, so a short walk never reads "0 km". Null without a distance; the
// archive writes 0 for a sport that has none (weight training).
export function formatDistance(meters: number | null, format: ExerciseViewFormat) {
  if (!meters) {
    return null;
  }
  return formatKilometers(Math.max(1, Math.round(meters / 100)) / 10, format);
}

// Kilometres already rounded, as the distance charts get them, 0 included.
export function formatKilometers(kilometers: number, format: TextFormat) {
  return format.translate('activities.distance', { value: formatDecimal(kilometers, format.language) });
}

// The same with thousands separated (`1,234.5 km`), for the large totals: the "This year" card's, and the one in the header of
// "Bike distances".
export function formatGroupedKilometers(kilometers: number, format: TextFormat) {
  return format.translate('activities.distance', { value: formatGroupedDecimal(kilometers, format.language) });
}

// `1 h 32 min`, like a session's duration (the elapsed time too). Null without a time, or with one that would read
// "0 min".
export function formatMovingTime(seconds: number | null, format: ExerciseViewFormat) {
  return seconds === null || Math.round(seconds / 60) === 0 ? null : formatDurationSeconds(seconds, format);
}

// `142 bpm`, of a whole heart rate.
export function formatHeartRate(heartRate: number, format: TextFormat) {
  return format.translate('activities.heartRate', { value: formatDecimal(heartRate, format.language) });
}

// `187 W`, of whole watts.
export function formatPower(watts: number, format: TextFormat) {
  return format.translate('activities.power', { value: formatDecimal(watts, format.language) });
}

// What a cadence counts: a bike's turns, both feet's steps, or a sport's own strokes, whose unit is only "a minute".
export type CadenceKind = 'bike' | 'foot' | 'neutral';

// `88 rpm`, `172 spm` or `28 /min`.
export function formatCadence(cadence: number, kind: CadenceKind, format: TextFormat) {
  return format.translate(`activities.cadence.${kind}`, { value: formatDecimal(cadence, format.language) });
}

// `27.4 km/h`: at most one decimal.
export function formatSpeed(kilometersPerHour: number, format: TextFormat) {
  return format.translate('activities.speed', {
    value: formatDecimal(Math.round(kilometersPerHour * 10) / 10, format.language),
  });
}

// `5:12 min/km`, from seconds per kilometre. Rounded before it is split, so it never reads "4:60".
export function formatPace(secondsPerKilometer: number, format: TextFormat) {
  return format.translate('activities.pace', { value: formatClock(Math.round(secondsPerKilometer)) });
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
