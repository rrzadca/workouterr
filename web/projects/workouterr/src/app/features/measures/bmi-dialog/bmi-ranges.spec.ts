import bmiFile from '../../../../../../../../contracts/domain-cases/bmi.json';
import { bmiRanges } from './bmi-ranges';

// Task 105, AC-12: the API's rule is tested with the same cases, which have a BMI on both sides of every limit.
describe('bmiRanges', () => {
  it.each(bmiFile.cases.flatMap(({ description, expected }) => (expected ? [{ description, expected }] : [])))(
    'has the BMI in its own range alone: $description',
    ({ expected }) => {
      const fitting = bmiRanges.filter(
        ({ lowest, highest }) =>
          (lowest === null || expected.value >= lowest) && (highest === null || expected.value <= highest),
      );

      expect(fitting.map(({ range }) => range)).toEqual([expected.range]);
    },
  );
});
