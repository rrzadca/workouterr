import { z } from 'zod';

// The shapes the case files of `contracts/domain-cases/` share, read strictly like the files themselves. Optional
// fields are the ones a case leaves out (a metric the exercise doesn't track); none is ever null.

export const TrackedMetrics = z.enum(['WEIGHT_REPS', 'REPS', 'TIME']);

export const ProgressionMark = z.enum(['KEEP', 'INCREASE', 'DECREASE']);

export const Target = z.strictObject({
  weight: z.number().optional(),
  reps: z.number().int().optional(),
  timeSeconds: z.number().int().optional(),
});

export const ProgressionStrategy = z.strictObject({
  metrics: TrackedMetrics,
  repLadder: z.array(z.number().int()).optional(),
  weightStep: z.number().optional(),
  timeStepSeconds: z.number().int().optional(),
});
