import { z } from 'zod';
import progressionFile from '../../../../../contracts/domain-cases/progression.json';
import { ProgressionMark, ProgressionStrategy, Target } from '../testing/case-schemas';
import { loadDomainCases } from '../testing/domain-case-file';
import { applyProgression } from './progression';

const ProgressionInput = z.strictObject({ strategy: ProgressionStrategy, target: Target, mark: ProgressionMark });

const cases = loadDomainCases(progressionFile, ProgressionInput, Target);

describe('applyProgression', () => {
  // Strict equality: a weight must be the case's number itself (0.3, never 0.30000000000000004), and the target must
  // gain no field its metrics don't track.
  it.each(cases)('$description', ({ input, expected }) => {
    expect(applyProgression(input.target, input.mark, input.strategy)).toStrictEqual(expected);
  });
});
