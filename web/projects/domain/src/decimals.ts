// Exact sums of decimals with at most 2 places (weights and their steps, the API's limit). Plain numbers can't add
// them exactly (0.1 + 0.2 is 0.30000000000000004), so both are counted in whole hundredths, which numbers hold
// exactly, and the sum is turned back into the number closest to its decimal: 41.25 + 2.5 is 43.75, never 43.749….
// Subtract by adding the negative.
export function addDecimals(first: number, second: number) {
  return (Math.round(first * 100) + Math.round(second * 100)) / 100;
}

// A decimal with at most 2 places taken a whole number of times, as exactly: 41.25 × 30 is 1237.5, 0.07 × 100 is 7, never
// 7.000000000000001.
export function multiplyDecimal(value: number, times: number) {
  return (Math.round(value * 100) * times) / 100;
}
