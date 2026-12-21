/**
 * What a set of the exercise records: bench press = weight + reps, pull-up = reps, plank = time, farmer's walk =
 * weight + time.
 */
export type TrackedMetrics = 'WEIGHT_REPS' | 'REPS' | 'TIME' | 'WEIGHT_TIME';

/** Which values a set and a target of each combination hold, as `TrackedMetricsExtensions` in the API. */
const trackedValues: Record<TrackedMetrics, { weight: boolean; reps: boolean; time: boolean }> = {
  WEIGHT_REPS: { weight: true, reps: true, time: false },
  REPS: { weight: false, reps: true, time: false },
  TIME: { weight: false, reps: false, time: true },
  WEIGHT_TIME: { weight: true, reps: false, time: true },
};

export const tracksWeight = (metrics: TrackedMetrics) => trackedValues[metrics].weight;
export const tracksReps = (metrics: TrackedMetrics) => trackedValues[metrics].reps;
export const tracksTime = (metrics: TrackedMetrics) => trackedValues[metrics].time;
