import { valueFormatFor } from '../../session/services/session-format.testing';
import { activityView, formatDistance, formatMovingTime } from './activity-format';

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

describe('activityView', () => {
  const ride = {
    name: 'Morning loop',
    sport: 'Jazda',
    sportType: 'Ride',
    distanceMeters: 34709,
    movingTimeSeconds: 5548,
  };

  it("has the sport's icon, the name as written on Strava, and the sport, distance and moving time", () => {
    expect(activityView(ride, english)).toEqual({
      icon: 'bike',
      title: 'Morning loop',
      details: ['Ride', '34.7 km', '1 h 32 min'],
    });
  });

  it('leaves out what the activity lacks', () => {
    const training = { ...ride, sportType: 'WeightTraining', distanceMeters: 0, movingTimeSeconds: null };

    expect(activityView(training, english)).toMatchObject({ icon: 'dumbbell', details: ['Weight Training'] });
  });
});
