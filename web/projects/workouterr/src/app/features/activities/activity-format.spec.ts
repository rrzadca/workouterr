import { GetActivityResponse, ListActivitiesResponse, type ActivityDetailsResponse } from '@workouterr/api-client';
import { valueFormatFor } from '../session/services/session-format.testing';
import {
  activityValues,
  formatCadence,
  formatDistance,
  formatGroupedKilometers,
  formatMovingTime,
  formatPace,
  formatPower,
  formatSpeed,
} from './activity-format';

const english = valueFormatFor('REPS');
const polish = valueFormatFor('REPS', { language: 'pl' });
const inBoth = <Value>(write: (value: Value, format: typeof english) => string | null, value: Value) => [
  write(value, english),
  write(value, polish),
];

describe('formatDistance', () => {
  it('writes km with at most one decimal, in the language', () => {
    expect(inBoth(formatDistance, 34709)).toEqual(['34.7 km', '34,7 km']);
    expect(inBoth(formatDistance, 1050)).toEqual(['1.1 km', '1,1 km']);
    expect(inBoth(formatDistance, 10_000)).toEqual(['10 km', '10 km']);
  });

  it('never rounds a short distance down to none', () => {
    expect(inBoth(formatDistance, 30)).toEqual(['0.1 km', '0,1 km']);
    expect(formatDistance(49, english)).toBe('0.1 km');
  });

  it('writes none for no distance, or 0', () => {
    expect(formatDistance(null, english)).toBeNull();
    expect(formatDistance(0, english)).toBeNull();
  });
});

// Task 106, AC-11: Polish separates thousands from five digits on, with a space that doesn't break.
describe('formatGroupedKilometers', () => {
  it('separates thousands, in the language', () => {
    expect(inBoth(formatGroupedKilometers, 1234.5)).toEqual(['1,234.5 km', '1234,5 km']);
    expect(inBoth(formatGroupedKilometers, 12_345.6)).toEqual(['12,345.6 km', '12\u00a0345,6 km']);
    expect(inBoth(formatGroupedKilometers, 0)).toEqual(['0 km', '0 km']);
  });
});

describe('formatMovingTime', () => {
  it("writes it like a session's duration", () => {
    expect(inBoth(formatMovingTime, 5548)).toEqual(['1 h 32 min', '1 godz. 32 min']);
    expect(formatMovingTime(2154, english)).toBe('36 min');
  });

  it('writes none for no moving time, or one that would read "0 min"', () => {
    expect(formatMovingTime(null, english)).toBeNull();
    expect(formatMovingTime(0, english)).toBeNull();
    expect(formatMovingTime(20, english)).toBeNull();
  });
});

// Task 125, AC-4 and AC-5
describe('the values of a recording', () => {
  it('writes the power in whole watts', () => {
    expect(inBoth(formatPower, 187)).toEqual(['187 W', '187 W']);
  });

  it.each([
    ['bike', ['88 rpm', '88 obr./min']],
    ['foot', ['88 spm', '88 kroków/min']],
    ['neutral', ['88 /min', '88 /min']],
  ] as const)('writes the cadence of the kind "%s" with its unit', (kind, texts) => {
    expect(inBoth((cadence: number, format) => formatCadence(cadence, kind, format), 88)).toEqual(texts);
  });

  it('writes the speed in km/h with at most one decimal, in the language', () => {
    expect(inBoth(formatSpeed, 11.556)).toEqual(['11.6 km/h', '11,6 km/h']);
    expect(inBoth(formatSpeed, 30)).toEqual(['30 km/h', '30 km/h']);
    expect(formatSpeed(0, english)).toBe('0 km/h');
  });

  it.each([
    [1000 / 3.21, '5:12 min/km'],
    [299.6, '5:00 min/km'],
    [303, '5:03 min/km'],
    [1200, '20:00 min/km'],
  ])('writes the pace %d in minutes and whole seconds, never 60 of them', (pace, text) => {
    expect(inBoth(formatPace, pace)).toEqual([text, text]);
  });
});

describe('activityValues', () => {
  const ride: ActivityDetailsResponse = {
    id: '9e9e9e9e-0000-4000-8000-000000000001',
    name: 'Morning loop',
    sport: 'Jazda',
    sportType: 'Ride',
    source: 'STRAVA_ARCHIVE',
    localDate: '2026-12-19',
    localStartTime: '10:02:03',
    distanceMeters: 34709,
    movingTimeSeconds: 5548,
    elapsedTimeSeconds: 5797,
    elevationGainMeters: 235.4,
    averageHeartRate: 140.6,
    maxHeartRate: 166,
    calories: 1073.2,
    commute: false,
  };
  const inWords = (activity: ActivityDetailsResponse, format: typeof english) =>
    activityValues(activity, format).map(({ label, text }) => `${label}: ${text}`);

  it('labels every value, with its unit, in the language', () => {
    expect(inWords(ride, english)).toEqual([
      'Distance: 34.7 km',
      'Moving time: 1 h 32 min',
      'Elapsed time: 1 h 37 min',
      'Elevation gain: 235 m',
      'Average heart rate: 141 bpm',
      'Max heart rate: 166 bpm',
      'Calories: 1073 kcal',
    ]);
    expect(inWords(ride, polish)).toEqual([
      'Dystans: 34,7 km',
      'Czas ruchu: 1 godz. 32 min',
      'Czas całkowity: 1 godz. 37 min',
      'Przewyższenie: 235 m',
      'Średnie tętno: 141 ud./min',
      'Maksymalne tętno: 166 ud./min',
      'Kalorie: 1073 kcal',
    ]);
  });

  // Task 100, AC-12
  it('writes the steps after the elapsed time, as a plain number', () => {
    const walk = { ...ride, sportType: 'Walk', steps: 8438 };

    expect(inWords(walk, english).slice(2, 4)).toEqual(['Elapsed time: 1 h 37 min', 'Steps: 8438']);
    expect(inWords(walk, polish).slice(2, 4)).toEqual(['Czas całkowity: 1 godz. 37 min', 'Kroki: 8438']);
  });

  // Task 100, AC-12: an API from before the steps leaves the field out.
  it.each([
    ['null', { steps: null }],
    ['0', { steps: 0 }],
    ['not in the answer', {}],
  ])('has no line for steps that are %s', (_, steps) => {
    expect(inWords({ ...ride, ...steps }, english)).toEqual(inWords(ride, english));
    expect(inWords({ ...ride, ...steps }, english).join()).not.toContain('Steps');
  });

  it.each([
    ['missing', null, null],
    ['0', 0, 0],
    ['too small to read as anything but 0', 0.4, 20],
  ])('leaves out values that are %s', (_, value, seconds) => {
    const empty = {
      ...ride,
      distanceMeters: value === 0.4 ? null : value,
      movingTimeSeconds: seconds,
      elapsedTimeSeconds: seconds,
      elevationGainMeters: value,
      averageHeartRate: value,
      maxHeartRate: value,
      calories: value,
      steps: value,
    };

    expect(activityValues(empty, english)).toEqual([]);
  });
});

// The answers' JSON as the API writes it (`ActivityEndpointTests`): a schema that refused one would fail the page.
describe("the API's answers", () => {
  const archiveRide = {
    id: '9e9e9e9e-0000-4000-8000-000000000001',
    name: 'Morning loop',
    sport: 'Jazda',
    sportType: 'Ride',
    localDate: '2026-12-19',
    distanceMeters: 34709.5,
    movingTimeSeconds: 5548,
  };
  const garminTrip = {
    id: '9e9e9e9e-0000-4000-8000-000000000002',
    name: 'Day trip',
    sport: 'Motorcycling',
    sportType: null,
    localDate: '2026-12-19',
    distanceMeters: null,
    movingTimeSeconds: null,
  };

  it('pass the generated schemas, from each source', () => {
    const list = [
      { ...garminTrip, startedAt: '2026-12-18T23:00:00+00:00' },
      { ...archiveRide, startedAt: '2026-12-19T09:02:03+00:00' },
    ];
    expect(ListActivitiesResponse.parse(list)).toEqual(list);

    const details = {
      ...archiveRide,
      source: 'STRAVA_ARCHIVE',
      localStartTime: '10:02:03',
      elapsedTimeSeconds: 5797,
      elevationGainMeters: 235.4,
      averageHeartRate: 140.2,
      maxHeartRate: 166,
      calories: 1073,
      commute: true,
    };
    // Without the steps, as an API from before task 100 answers, and with them.
    expect(GetActivityResponse.parse(details)).toEqual(details);
    const walk = { ...details, sportType: 'Walk', steps: 8438 };
    expect(GetActivityResponse.parse(walk)).toEqual(walk);
    const withoutValues = {
      ...garminTrip,
      source: 'GARMIN',
      localStartTime: '00:00:00',
      elapsedTimeSeconds: null,
      elevationGainMeters: null,
      averageHeartRate: null,
      maxHeartRate: null,
      calories: null,
      commute: false,
      steps: null,
    };
    expect(GetActivityResponse.parse(withoutValues)).toEqual(withoutValues);
  });
});
