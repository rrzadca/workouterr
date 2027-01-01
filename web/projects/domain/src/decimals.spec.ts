import { addDecimals, multiplyDecimal } from './decimals';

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

// Task 122, AC-5
describe('multiplyDecimal', () => {
  it.each([
    [0.07, 100, 7],
    [0.1, 3, 0.3],
    [41.25, 30, 1237.5],
    [1.1, 3, 3.3],
    [999.99, 100, 99999],
    [40, 0, 0],
  ])('%d × %d is exactly %d', (value, times, product) => {
    expect(multiplyDecimal(value, times)).toBe(product);
  });
});
