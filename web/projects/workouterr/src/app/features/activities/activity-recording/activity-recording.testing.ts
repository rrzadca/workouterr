import { TestBed } from '@angular/core/testing';
import type { ActivityRecordingResponse, RecordingPointResponse } from '@workouterr/api-client';
import { FakeRecordingLineChart } from '../../charts/charts.testing';
import { RecordingLineChart } from '../../charts/recording-line-chart/recording-line-chart';
import { ActivityRecording } from './activity-recording';

// What the specs of an activity's recording and of the details dialog share.

const point = (seconds: number, heartRate: number | null): RecordingPointResponse => ({
  seconds,
  latitude: null,
  longitude: null,
  heartRate,
  power: null,
  cadence: null,
  speed: null,
});

// 2 h 5 min with a pause: lowest at 0:01:10, highest at 1:24:30, and 142 at 1:02:15.
export const rideRecording: ActivityRecordingResponse = {
  stretches: [
    { points: [point(0, 100), point(70, 92), point(1800, null), point(3735, 142)] },
    { points: [point(5070, 171), point(7500, 120)] },
  ],
};
export const recordingWithoutHeartRate: ActivityRecordingResponse = {
  stretches: [{ points: [point(0, null), point(10, null)] }],
};

// Puts a stand-in in place of the drawing, which has its own spec.
export async function useFakeRecordingLineChart() {
  TestBed.overrideComponent(ActivityRecording, {
    remove: { imports: [RecordingLineChart] },
    add: { imports: [FakeRecordingLineChart] },
  });
  // A component with a deferred block is overridden asynchronously.
  await TestBed.compileComponents();
}
