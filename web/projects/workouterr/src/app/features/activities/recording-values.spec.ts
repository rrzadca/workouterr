import type { ActivityRecordingResponse } from '@workouterr/api-client';
import { valueFormatFor } from '../session/services/session-format.testing';
import {
  recordedPoint,
  recordingOf,
  recordingWithoutValues,
  rideRecording,
} from './activity-recording/activity-recording.testing';
import { recordedValues } from './recording-values';

const english = valueFormatFor('REPS');
const polish = valueFormatFor('REPS', { language: 'pl' });

const chartOf = (
  name: string,
  recording: ActivityRecordingResponse,
  sportType: string | null = 'Ride',
  format = english,
) => recordedValues(recording, sportType, format).find((value) => value.name === name)!;
const titles = (recording: ActivityRecordingResponse, sportType: string | null = 'Ride') =>
  recordedValues(recording, sportType, english).map(({ title }) => title);
const heights = (chart: { line: { rows: readonly (readonly [number, number | null])[] } }) =>
  chart.line.rows.map(([, value]) => value);

// Task 125
describe('recordedValues', () => {
  // AC-1 and AC-15
  it('has the four values of a ride in their order, each in its own colour', () => {
    expect(
      recordedValues(rideRecording, 'Ride', english).map(({ title, colourToken }) => [title, colourToken]),
    ).toEqual([
      ['Heart rate', '--chart-red'],
      ['Power', '--chart-square'],
      ['Cadence', '--chart-diamond'],
      ['Speed', '--chart-triangle'],
    ]);
  });

  // AC-2 and AC-3
  it('leaves out a value that is missing, or 0, in every point', () => {
    expect(titles(recordingOf(recordedPoint(0, { heartRate: 100, cadence: 54, speed: 1.3 })), 'Walk')).toEqual([
      'Heart rate',
      'Cadence',
      'Speed',
    ]);
    expect(
      titles(
        recordingOf(
          recordedPoint(0, { power: 0, cadence: 60, speed: null }),
          recordedPoint(10, { power: 0, cadence: 0, speed: 0 }),
        ),
      ),
    ).toEqual(['Cadence']);
    expect(titles(recordingWithoutValues)).toEqual([]);
    expect(titles({ stretches: [] })).toEqual([]);
  });

  it('leaves out the pace of a run that stood all along', () => {
    const standing = recordingOf(recordedPoint(0, { speed: 0 }), recordedPoint(10, { speed: 0.3 }));

    expect(titles(standing, 'Run')).toEqual([]);
    expect(titles(standing, 'Walk')).toEqual(['Speed']);
  });

  // AC-4 and AC-5
  describe('has the units of the sport', () => {
    const recording = recordingOf(recordedPoint(0, { heartRate: 142, power: 187, cadence: 86, speed: 3.21 }));
    const readings = (sportType: string | null, format: typeof english) =>
      recordedValues(recording, sportType, format).map(
        ({ title, line, formatReading }) => `${title}: ${formatReading(line.moments[0].value)}`,
      );

    it.each([
      ...['Ride', 'GravelRide', 'MountainBikeRide', 'EMountainBikeRide', 'EBikeRide', 'VirtualRide'].map(
        (sportType) => ({
          sportType,
          inEnglish: ['Cadence: 86 rpm', 'Speed: 11.6 km/h'],
          inPolish: ['Kadencja: 86 obr./min', 'Prędkość: 11,6 km/h'],
        }),
      ),
      ...['Run', 'TrailRun', 'VirtualRun'].map((sportType) => ({
        sportType,
        inEnglish: ['Cadence: 172 spm', 'Pace: 5:12 min/km'],
        inPolish: ['Kadencja: 172 kroków/min', 'Tempo: 5:12 min/km'],
      })),
      ...['Walk', 'Hike'].map((sportType) => ({
        sportType,
        inEnglish: ['Cadence: 172 spm', 'Speed: 11.6 km/h'],
        inPolish: ['Kadencja: 172 kroków/min', 'Prędkość: 11,6 km/h'],
      })),
      ...['Rowing', 'LearntLater', null].map((sportType) => ({
        sportType,
        inEnglish: ['Cadence: 86 /min', 'Speed: 11.6 km/h'],
        inPolish: ['Kadencja: 86 /min', 'Prędkość: 11,6 km/h'],
      })),
    ])('of $sportType', ({ sportType, inEnglish, inPolish }) => {
      expect(readings(sportType, english)).toEqual(['Heart rate: 142 bpm', 'Power: 187 W', ...inEnglish]);
      expect(readings(sportType, polish)).toEqual(['Tętno: 142 ud./min', 'Moc: 187 W', ...inPolish]);
    });
  });

  // AC-6
  it.each([
    { name: 'power', values: { power: 612 }, axis: { min: 0, max: 800, interval: 200 } },
    { name: 'power', values: { power: 200 }, axis: { min: 0, max: 250, interval: 50 } },
    { name: 'cadence', values: { cadence: 96 }, axis: { min: 0, max: 100, interval: 20 } },
    { name: 'speed', values: { speed: 11.45 }, axis: { min: 0, max: 50, interval: 10 } },
  ])('has an axis from 0 to above the highest $name ($values)', ({ name, values, axis }) => {
    const chart = chartOf(
      name,
      recordingOf(recordedPoint(0, { power: 1, cadence: 1, speed: 1 }), recordedPoint(10, values)),
    );

    expect(chart.valueAxis).toEqual(axis);
  });

  // AC-7 and AC-10
  it("draws a run's stop along the slow end of its axis, and reads no pace there", () => {
    const pace = chartOf(
      'speed',
      recordingOf(
        ...[1000 / 300, 1000 / 300, 1000 / 290, 0, 0.5].map((speed, index) => recordedPoint(index * 10, { speed })),
      ),
      'Run',
    );

    expect(pace.valueAxis).toMatchObject({ max: 450, isInverse: true });
    expect(heights(pace).slice(3)).toEqual([450, 450]);
    expect(pace.line.moments.map(({ value }) => pace.formatReading(value))).toEqual([
      '5:00 min/km',
      '5:00 min/km',
      '4:50 min/km',
      '–',
      '–',
    ]);
    expect(pace.formatAxisLabel(450)).toBe('7:30 min/km');
  });

  // AC-8
  it('keeps zeros while coasting, and the gaps of missing values', () => {
    const recording = recordingOf(
      recordedPoint(0, { power: 180 }),
      recordedPoint(10, { power: 0 }),
      recordedPoint(20, { power: null }),
      recordedPoint(30, { power: 190 }),
    );

    expect(heights(chartOf('power', recording))).toEqual([180, 0, null, 190]);
  });

  // AC-11
  it('tells every label its axis has', () => {
    expect(chartOf('power', rideRecording).axisLabels).toEqual(['0 W', '200 W', '400 W', '600 W', '800 W']);
  });

  // AC-17
  it('has a sentence for screen readers, in the language', () => {
    const sentences = (format: typeof english) =>
      recordedValues(rideRecording, 'Ride', format).map(({ sentence }) => sentence);
    expect(sentences(english)).toEqual([
      'Heart rate from 92 to 171 bpm, over 2 h 5 min. Lowest at 0:01:10, highest at 1:24:30.',
      'Power up to 612 W, over 2 h 5 min. Highest at 1:24:30.',
      'Cadence up to 96 rpm, over 2 h 5 min. Highest at 1:24:30.',
      'Speed up to 41.2 km/h, over 2 h 5 min. Highest at 1:24:30.',
    ]);
    expect(sentences(polish)).toEqual([
      'Tętno od 92 do 171 ud./min w ciągu 2 godz. 5 min. Najniższe po 0:01:10, najwyższe po 1:24:30.',
      'Moc do 612 W w ciągu 2 godz. 5 min. Najwyższa po 1:24:30.',
      'Kadencja do 96 obr./min w ciągu 2 godz. 5 min. Najwyższa po 1:24:30.',
      'Prędkość do 41,2 km/h w ciągu 2 godz. 5 min. Najwyższa po 1:24:30.',
    ]);

    const run = recordingOf(
      recordedPoint(0, { speed: 3 }),
      recordedPoint(1870, { speed: 1000 / 282 }),
      recordedPoint(2700, { speed: 0 }),
    );
    expect(chartOf('speed', run, 'Run').sentence).toBe('Fastest pace 4:42 min/km, over 45 min, at 0:31:10.');
    expect(chartOf('speed', run, 'Run', polish).sentence).toBe(
      'Najszybsze tempo 4:42 min/km w ciągu 45 min, po 0:31:10.',
    );
  });

  // Task 135
  describe('has its average in its header', () => {
    const recording = recordingOf(recordedPoint(0, { heartRate: 100, power: 100, cadence: 50, speed: 5 }));
    const headers = (
      averages: Partial<Omit<ActivityRecordingResponse, 'stretches'>>,
      sportType: string | null = 'Ride',
      format = english,
    ) => recordedValues({ ...recording, ...averages }, sportType, format).map(({ header }) => header);
    const averages = { averageHeartRate: 139.6, averagePower: 187, averageCadence: 86.25, averageSpeed: 3.2051 };

    // AC-9, and AC-10's steps of both legs: doubled before they are rounded.
    it.each([
      {
        sportType: 'Ride',
        inEnglish: ['Cadence: avg 86 rpm', 'Speed: avg 11.5 km/h'],
        inPolish: ['Kadencja: śr. 86 obr./min', 'Prędkość: śr. 11,5 km/h'],
      },
      {
        sportType: 'Run',
        inEnglish: ['Cadence: avg 173 spm', 'Pace: avg 5:12 min/km'],
        inPolish: ['Kadencja: śr. 173 kroków/min', 'Tempo: śr. 5:12 min/km'],
      },
      {
        sportType: 'Walk',
        inEnglish: ['Cadence: avg 173 spm', 'Speed: avg 11.5 km/h'],
        inPolish: ['Kadencja: śr. 173 kroków/min', 'Prędkość: śr. 11,5 km/h'],
      },
      ...['Rowing', null].map((sportType) => ({
        sportType,
        inEnglish: ['Cadence: avg 86 /min', 'Speed: avg 11.5 km/h'],
        inPolish: ['Kadencja: śr. 86 /min', 'Prędkość: śr. 11,5 km/h'],
      })),
    ])('of $sportType', ({ sportType, inEnglish, inPolish }) => {
      expect(headers(averages, sportType)).toEqual(['Heart rate: avg 140 bpm', 'Power: avg 187 W', ...inEnglish]);
      expect(headers(averages, sportType, polish)).toEqual(['Tętno: śr. 140 ud./min', 'Moc: śr. 187 W', ...inPolish]);
    });

    // AC-10. A single moment as slow as the last one reads no pace, as it is standing.
    it.each([
      { averageSpeed: 1000 / 299.7, pace: '5:00' },
      { averageSpeed: 0.8, pace: '20:50' },
    ])('as a pace in whole seconds ($pace)', ({ averageSpeed, pace }) => {
      expect(headers({ averageSpeed }, 'Run').at(-1)).toBe(`Pace: avg ${pace} min/km`);
    });

    // AC-11
    it('or only its name without one', () => {
      expect(headers({})).toEqual(['Heart rate', 'Power', 'Cadence', 'Speed']);
      expect(headers({ ...averages, averagePower: null })).toEqual([
        'Heart rate: avg 140 bpm',
        'Power',
        'Cadence: avg 86 rpm',
        'Speed: avg 11.5 km/h',
      ]);
      expect(headers({ averageSpeed: 0 }, 'Run').at(-1)).toBe('Pace');
    });

    // Task 136, AC-6: the height of its line.
    it.each([
      { sportType: 'Ride', shown: [140, 187, 86, 11.53836] },
      { sportType: 'Run', shown: [140, 187, 173, 312.00274] },
      { sportType: 'Walk', shown: [140, 187, 173, 11.53836] },
    ])('as the number the header reads, of $sportType', ({ sportType, shown }) => {
      const charts = recordedValues({ ...recording, ...averages }, sportType, english);

      for (const [index, { average, header, formatReading }] of charts.entries()) {
        expect(average).toBeCloseTo(shown[index], 4);
        expect(header).toContain(`: avg ${formatReading(average!)}`);
      }
    });

    // Task 136, AC-10
    it('as no number without one', () => {
      const numbers = (given: Partial<Omit<ActivityRecordingResponse, 'stretches'>>, sportType = 'Ride') =>
        recordedValues({ ...recording, ...given }, sportType, english).map(({ average }) => average);

      expect(numbers({})).toEqual([null, null, null, null]);
      expect(numbers({ averageHeartRate: 139.6, averagePower: null })).toEqual([140, null, null, null]);
      expect(numbers({ averageSpeed: 0 }, 'Run').at(-1)).toBeNull();
    });
  });
});
