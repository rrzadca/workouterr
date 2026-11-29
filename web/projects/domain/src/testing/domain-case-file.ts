import { z } from 'zod';

/** One case of a rule: what it is given, what it must answer, and why (the test's name). */
export interface DomainCase<Input, Expected> {
  description: string;
  input: Input;
  expected: Expected;
}

/**
 * The cases of a file of `contracts/domain-cases/`, shared with the C# domain tests. Specs import the committed file
 * itself, never a copy. Read strictly, like the C# tests: an unknown, missing or mistyped field fails the test instead
 * of being read as a missing value, and descriptions must be unique within the file.
 */
export function loadDomainCases<Input, Expected>(
  file: unknown,
  input: z.ZodType<Input>,
  expected: z.ZodType<Expected>,
): DomainCase<Input, Expected>[] {
  const { cases } = z
    .strictObject({
      description: z.string(),
      cases: z.array(z.strictObject({ description: z.string(), input, expected })),
    })
    .parse(file);

  const descriptions = new Set(cases.map((domainCase) => domainCase.description));
  if (descriptions.size !== cases.length) {
    throw new Error('Case descriptions must be unique within a file.');
  }
  return cases;
}
