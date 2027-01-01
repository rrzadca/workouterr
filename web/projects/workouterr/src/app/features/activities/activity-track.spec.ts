import type { RecordingPointResponse } from '@workouterr/api-client';
import { recordedPoint, recordingOf } from './activity-recording/activity-recording.testing';
import { recordedTrack } from './activity-track';

const at = (seconds: number, latitude: number, longitude: number): RecordingPointResponse => ({
  ...recordedPoint(seconds),
  latitude,
  longitude,
});
const position = (latitude: number, longitude: number) => ({ latitude, longitude });

// Task 126
describe('recordedTrack', () => {
  it('has the positions in their order, from the start to the finish', () => {
    const track = recordedTrack(recordingOf(at(0, 50, 19), at(10, 50.1, 19.1), at(20, 50.2, 19.2)), 'Ride')!;

    expect(track.pieces).toEqual([[position(50, 19), position(50.1, 19.1), position(50.2, 19.2)]]);
    expect(track.start).toEqual(position(50, 19));
    expect(track.finish).toEqual(position(50.2, 19.2));
  });

  // AC-2
  it.each([
    ['no point', recordingOf()],
    ['no stretch', { stretches: [] }],
    ['no position', recordingOf(recordedPoint(0), recordedPoint(10))],
    ['one position', recordingOf(recordedPoint(0), at(10, 50, 19))],
  ])('is none with %s', (_, recording) => {
    expect(recordedTrack(recording, 'Ride')).toBeNull();
  });

  // AC-3
  it.each(['VirtualRide', 'VirtualRun', 'VirtualRow'])('is none for a %s', (sportType) => {
    expect(recordedTrack(recordingOf(at(0, 50, 19), at(10, 50.1, 19.1)), sportType)).toBeNull();
  });

  it.each(['Ride', 'Run', 'Kayaking', null])('is there for %s', (sportType) => {
    expect(recordedTrack(recordingOf(at(0, 50, 19), at(10, 50.1, 19.1)), sportType)).not.toBeNull();
  });

  // AC-4
  it('is cut at a pause and where positions are missing, also around one alone', () => {
    const track = recordedTrack(
      {
        stretches: [
          {
            points: [
              recordedPoint(0),
              at(10, 1, 1),
              at(20, 2, 2),
              recordedPoint(30),
              recordedPoint(40),
              at(50, 3, 3),
              recordedPoint(60),
              at(70, 4, 4),
            ],
          },
          { points: [at(200, 5, 5), at(210, 6, 6), recordedPoint(220)] },
        ],
      },
      'Ride',
    )!;

    expect(track.pieces).toEqual([
      [position(1, 1), position(2, 2)],
      [position(3, 3)],
      [position(4, 4)],
      [position(5, 5), position(6, 6)],
    ]);
    expect(track.start).toEqual(position(1, 1));
    expect(track.finish).toEqual(position(6, 6));
  });

  // 0° is a place: the equator and Greenwich.
  it('takes 0 for a position', () => {
    expect(recordedTrack(recordingOf(at(0, 0, 0), at(10, 0, 1)), 'Ride')?.start).toEqual(position(0, 0));
  });

  // AC-10
  it('knows the position of a recorded moment, or that it has none', () => {
    const track = recordedTrack(recordingOf(at(0, 1, 1), recordedPoint(10), at(20, 2, 2)), 'Ride')!;

    expect(track.positionAt(20)).toEqual(position(2, 2));
    expect(track.positionAt(10)).toBeNull();
    expect(track.positionAt(15)).toBeNull();
  });
});
