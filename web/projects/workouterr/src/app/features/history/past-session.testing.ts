import type {
  ActivityDetailsResponse,
  ExerciseResponse,
  SessionResponse,
  SessionSummaryResponse,
} from '@workouterr/api-client';

// What the specs of the details dialog and of the start page it opens over share: a session and a ride of Wednesday
// 16 December 2026, in the week those specs open on.

export const squat: ExerciseResponse = {
  id: '0c1d2e3f-0000-4000-8000-000000000001',
  name: 'Squat',
  description: null,
  metrics: 'WEIGHT_REPS',
  weightStep: 2.5,
  timeStepSeconds: null,
  perSide: false,
  muscleGroups: ['LEGS'],
  isArchived: false,
};
// Archived, and known only from its list: without it the reps would read as another metric's.
export const oldPlank: ExerciseResponse = {
  ...squat,
  id: '0c1d2e3f-0000-4000-8000-000000000002',
  name: 'Plank',
  metrics: 'TIME',
  weightStep: null,
  timeStepSeconds: 5,
  perSide: true,
  isArchived: true,
};

// 12:00 to 13:12 in Warsaw: a squat marked to increase, with a note, and a plank skipped.
export const legs: SessionResponse = {
  id: '5e5e5e5e-0000-4000-8000-000000000001',
  version: 3,
  startedAt: '2026-12-16T11:00:00Z',
  timeZone: 'Europe/Warsaw',
  finishedAt: '2026-12-16T12:12:00Z',
  routineId: '6e6e6e6e-0000-4000-8000-000000000001',
  routineName: 'Legs',
  planName: 'PPL',
  planEntryId: '7e7e7e7e-0000-4000-8000-000000000001',
  exercises: [
    {
      id: '1c1d2e3f-0000-4000-8000-000000000001',
      exerciseId: squat.id,
      exerciseName: 'Squat',
      kind: 'ROUTINE',
      routineEntryId: '2c1d2e3f-0000-4000-8000-000000000001',
      targetWeight: 40,
      targetReps: 10,
      targetTimeSeconds: null,
      mark: 'INCREASE',
      note: 'Deep.',
      sets: [
        {
          id: '3c1d2e3f-0000-4000-8000-000000000001',
          weight: 40,
          reps: 10,
          timeSeconds: null,
          loggedAt: '2026-12-16T11:10:00Z',
        },
      ],
    },
    {
      id: '1c1d2e3f-0000-4000-8000-000000000002',
      exerciseId: oldPlank.id,
      exerciseName: 'Plank',
      kind: 'ROUTINE',
      routineEntryId: '2c1d2e3f-0000-4000-8000-000000000002',
      targetWeight: null,
      targetReps: null,
      targetTimeSeconds: 45,
      mark: 'KEEP',
      note: null,
      sets: [],
    },
  ],
};

// The session with this mark on its squat.
export function markedLegs(mark: 'INCREASE' | 'DECREASE' | 'KEEP', version: number): SessionResponse {
  return { ...legs, version, exercises: [{ ...legs.exercises[0], mark }, legs.exercises[1]] };
}

export function summaryOf(session: SessionResponse): SessionSummaryResponse {
  return {
    id: session.id,
    version: session.version,
    startedAt: session.startedAt,
    timeZone: session.timeZone,
    finishedAt: session.finishedAt!,
    routineName: session.routineName,
    planName: session.planName,
    loggedSets: 1,
    weightLifted: 400,
  };
}

export const rideDetails: ActivityDetailsResponse = {
  id: '9e9e9e9e-0000-4000-8000-000000000001',
  name: 'Morning loop',
  sport: 'Jazda',
  sportType: 'Ride',
  source: 'STRAVA_ARCHIVE',
  localDate: '2026-12-16',
  localStartTime: '07:00:00',
  distanceMeters: 34709,
  movingTimeSeconds: 5548,
  elapsedTimeSeconds: null,
  elevationGainMeters: null,
  averageHeartRate: null,
  maxHeartRate: null,
  calories: null,
  commute: true,
};
