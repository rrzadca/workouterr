import { z } from 'zod';

// The shapes the case files of `contracts/domain-cases/` share, read strictly like the files themselves. Optional
// fields are the ones a case leaves out (a metric the exercise doesn't track); none is ever null.

export const TrackedMetrics = z.enum(['WEIGHT_REPS', 'REPS', 'TIME']);

export const ProgressionMark = z.enum(['KEEP', 'INCREASE', 'DECREASE']);

export const SessionExerciseKind = z.enum(['ROUTINE', 'SWAPPED', 'EXTRA']);

// A weight or weight step has at most 2 places (the API's limit), the precision `addDecimals` counts in: a case with
// more would pass in C# and be rounded in TypeScript, so it fails here instead.
const Weight = z.number().multipleOf(0.01);

export const Target = z.strictObject({
  weight: Weight.optional(),
  reps: z.number().int().optional(),
  timeSeconds: z.number().int().optional(),
});

export const ProgressionStrategy = z.strictObject({
  metrics: TrackedMetrics,
  repLadder: z.array(z.number().int()).optional(),
  weightStep: Weight.optional(),
  timeStepSeconds: z.number().int().optional(),
});
