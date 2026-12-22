import type { ActivitySummaryResponse } from '@workouterr/api-client';
import type { AppIconName } from '../../core/icons';

// The icon of each of Strava's sport types, one per family of sports, so it is always named: the sport's name
// beside it (the history) or as its label for screen readers (the week card). Every type the API knows is here, with its name in each language
// under `sports` in the translation files; `sports.spec.ts` checks both against the API's list.
export const sportIcons: Readonly<Record<string, AppIconName>> = {
  AlpineSki: 'mountain-snow',
  BackcountrySki: 'mountain-snow',
  Badminton: 'activity',
  Basketball: 'activity',
  Canoeing: 'waves',
  Cricket: 'activity',
  Crossfit: 'dumbbell',
  Dance: 'activity',
  EBikeRide: 'bike',
  Elliptical: 'activity',
  EMountainBikeRide: 'bike',
  Golf: 'activity',
  GravelRide: 'bike',
  Handcycle: 'bike',
  HighIntensityIntervalTraining: 'dumbbell',
  Hike: 'mountain',
  HybridRacing: 'activity',
  IceSkate: 'activity',
  InlineSkate: 'activity',
  Kayaking: 'waves',
  Kitesurf: 'waves',
  MountainBikeRide: 'bike',
  NordicSki: 'mountain-snow',
  Padel: 'activity',
  PhysicalTherapy: 'activity',
  Pickleball: 'activity',
  Pilates: 'activity',
  Racquetball: 'activity',
  Ride: 'bike',
  RockClimbing: 'mountain',
  RollerSki: 'activity',
  Rowing: 'waves',
  Run: 'sport-shoe',
  Sail: 'waves',
  Skateboard: 'activity',
  Snowboard: 'mountain-snow',
  Snowshoe: 'mountain-snow',
  Soccer: 'activity',
  Squash: 'activity',
  StairStepper: 'activity',
  StandUpPaddling: 'waves',
  Surfing: 'waves',
  Swim: 'waves',
  TableTennis: 'activity',
  Tennis: 'activity',
  TrailRun: 'sport-shoe',
  Velomobile: 'bike',
  VirtualRide: 'bike',
  VirtualRow: 'waves',
  VirtualRun: 'sport-shoe',
  Volleyball: 'activity',
  Walk: 'footprints',
  WeightTraining: 'dumbbell',
  Wheelchair: 'activity',
  Windsurf: 'waves',
  Workout: 'activity',
  Yoga: 'activity',
};

// The sport's icon and its name in the app's language. A sport without a type, or with one the API learnt after this
// build, gets the general icon and its name as the archive wrote it.
export function sportOf(
  { sport, sportType }: Pick<ActivitySummaryResponse, 'sport' | 'sportType'>,
  translate: (key: string, params: Record<string, unknown>) => string,
): { readonly icon: AppIconName; readonly name: string } {
  return sportType !== null && Object.hasOwn(sportIcons, sportType)
    ? { icon: sportIcons[sportType], name: translate(`sports.${sportType}`, {}) }
    : { icon: 'activity', name: sport };
}
