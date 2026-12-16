/**
 * The value, which the tracked metrics need: a target, set or strategy holds only its tracked metrics' values, as
 * `MetricValues.Required` in the API.
 */
export function required<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new Error('A value the tracked metrics need is missing.');
  }
  return value;
}
