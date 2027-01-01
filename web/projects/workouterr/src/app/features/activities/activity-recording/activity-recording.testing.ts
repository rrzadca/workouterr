import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ActivityRecordingResponse, RecordingPointResponse } from '@workouterr/api-client';
import { FakeRecordingLineChart } from '../../charts/charts.testing';
import { RecordingLineChart } from '../../charts/recording-line-chart/recording-line-chart';
import { ActivityMap } from '../activity-map/activity-map';
import type { ActivityTrack, TrackPosition } from '../activity-track';
import { ActivityRecording } from './activity-recording';

// What the specs of an activity's recording and of the details dialog share.

type RecordedValues = Partial<Omit<RecordingPointResponse, 'seconds'>>;

export const recordedPoint = (seconds: number, values: RecordedValues = {}): RecordingPointResponse => ({
  seconds,
  latitude: null,
  longitude: null,
  heartRate: null,
  power: null,
  cadence: null,
  speed: null,
  ...values,
});

export const recordingOf = (...points: RecordingPointResponse[]): ActivityRecordingResponse => ({
  stretches: [{ points }],
});

// 2 h 5 min with a pause: lowest at 0:01:10, highest at 1:24:30, and 142 at 1:02:15.
export const rideRecording: ActivityRecordingResponse = {
  stretches: [
    {
      points: [
        recordedPoint(0, { heartRate: 100, power: 150, cadence: 80, speed: 5 }),
        recordedPoint(70, { heartRate: 92, power: 0, cadence: 0, speed: 8 }),
        recordedPoint(1800, { power: 200, cadence: 90, speed: 7 }),
        recordedPoint(3735, { heartRate: 142, power: 187, cadence: null, speed: 7.61 }),
      ],
    },
    {
      points: [
        recordedPoint(5070, { heartRate: 171, power: 612, cadence: 96, speed: 11.45 }),
        recordedPoint(7500, { heartRate: 120, power: 140, cadence: 85, speed: 4 }),
      ],
    },
  ],
};
export const recordingWithoutValues = recordingOf(recordedPoint(0), recordedPoint(10));

// Stands in for the map, which has its own spec.
@Component({ selector: 'app-activity-map', templateUrl: '../../charts/charts.testing.html' })
export class FakeActivityMap {
  readonly track = input.required<ActivityTrack>();
  readonly markedPosition = input.required<TrackPosition | null>();
}

// Puts stand-ins in place of the map and the charts' drawing, which have their own specs.
export async function useFakeDrawings() {
  TestBed.overrideComponent(ActivityRecording, {
    remove: { imports: [ActivityMap, RecordingLineChart] },
    add: { imports: [FakeActivityMap, FakeRecordingLineChart] },
  });
  // A component with deferred blocks is overridden asynchronously.
  await TestBed.compileComponents();
}
