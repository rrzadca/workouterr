import { z } from 'zod';
import preSelectFile from '../../../../../contracts/domain-cases/pre-select.json';
import { loadDomainCases } from '../testing/domain-case-file';
import { preSelectMark } from './pre-select';

const TrackedMetrics = z.enum(['WEIGHT_REPS', 'REPS', 'TIME']);
const ProgressionMark = z.enum(['KEEP', 'INCREASE', 'DECREASE']);
const Target = z.strictObject({
  weight: z.number().optional(),
  reps: z.number().int().optional(),
  timeSeconds: z.number().int().optional(),
});
const SessionSet = Target.extend({ logged: z.boolean() });
const PreSelectInput = z.strictObject({
  metrics: TrackedMetrics,
  target: Target,
  routineSetCount: z.number().int(),
  sets: z.array(SessionSet),
});

const cases = loadDomainCases(preSelectFile, PreSelectInput, ProgressionMark);

describe('preSelectMark', () => {
  it.each(cases)('$description', ({ input, expected }) => {
    expect(preSelectMark(input.metrics, input.target, input.routineSetCount, input.sets)).toBe(expected);
  });
});
