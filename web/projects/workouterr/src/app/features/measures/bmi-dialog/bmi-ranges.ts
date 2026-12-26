import type { BmiRange } from '@workouterr/api-client';

// A range as the dialog writes it: the lowest and the highest BMI in it, with one decimal like every BMI. Null where it
// has no end.
export interface BmiRangeNumbers {
  readonly range: BmiRange;
  readonly lowest: number | null;
  readonly highest: number | null;
}

// The WHO's ranges for adults, the lowest first. The API decides which one a BMI is in (`BmiRules`); these are the same
// limits for the reader, held to its rule by the shared domain cases (`bmi-ranges.spec.ts`).
export const bmiRanges: readonly BmiRangeNumbers[] = [
  { range: 'UNDERWEIGHT', lowest: null, highest: 18.4 },
  { range: 'NORMAL_WEIGHT', lowest: 18.5, highest: 24.9 },
  { range: 'OVERWEIGHT', lowest: 25, highest: 29.9 },
  { range: 'OBESITY', lowest: 30, highest: null },
];
