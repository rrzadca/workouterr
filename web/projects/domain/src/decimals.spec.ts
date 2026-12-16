import { addDecimals } from './decimals';

describe('addDecimals', () => {
  it.each([
    [0.1, 0.2, 0.3],
    [41.25, 2.5, 43.75],
    [40, -2.5, 37.5],
    [1.1, 1.1, 2.2],
    [0.07, -0.07, 0],
    [999.99, 0.01, 1000],
  ])('%d + %d is exactly %d', (first, second, sum) => {
    expect(addDecimals(first, second)).toBe(sum);
  });

  it('adds whole numbers as they are', () => {
    expect(addDecimals(10, 1)).toBe(11);
  });
});
