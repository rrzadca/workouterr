import { z } from 'zod';
import prefillFile from '../../../../../contracts/domain-cases/prefill.json';
import { ProgressionMark, ProgressionStrategy, SessionExerciseKind, Target } from '../testing/case-schemas';
import { loadDomainCases } from '../testing/domain-case-file';
import { findPrefill } from './prefill';

const PastSessionExercise = z.strictObject({
  id: z.guid(),
  exerciseId: z.guid(),
  kind: SessionExerciseKind,
  target: Target.optional(),
  loggedSets: z.number().int(),
  routineEntryId: z.guid().optional(),
  strategy: ProgressionStrategy.optional(),
  mark: ProgressionMark.optional(),
});
const PastSession = z.strictObject({
  startedAt: z.iso.datetime({ offset: true }),
  exercises: z.array(PastSessionExercise),
});
const PrefillInput = z.strictObject({
  exerciseId: z.guid(),
  routineEntryId: z.guid().optional(),
  history: z.array(PastSession),
});
const Prefill = z.strictObject({ target: Target, sessionExerciseId: z.guid() }).nullable();

const cases = loadDomainCases(prefillFile, PrefillInput, Prefill);

describe('findPrefill', () => {
  it.each(cases)('$description', ({ input, expected }) => {
    expect(findPrefill(input.exerciseId, input.routineEntryId, input.history)).toStrictEqual(expected);
  });
});
