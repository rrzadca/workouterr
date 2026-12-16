// Exact sums of decimals with at most 2 places (weights and their steps, the API's limit). Plain numbers can't add
// them exactly (0.1 + 0.2 is 0.30000000000000004), so both are counted in whole hundredths, which numbers hold
// exactly, and the sum is turned back into the number closest to its decimal: 41.25 + 2.5 is 43.75, never 43.749….
// Subtract by adding the negative. The progression rules and the app's steppers use it.
export function addDecimals(first: number, second: number) {
  return (Math.round(first * 100) + Math.round(second * 100)) / 100;
}
