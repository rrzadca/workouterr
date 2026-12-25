import { ChartChoice } from './chart-choice';

// Task 92, AC-16 and AC-17
describe('ChartChoice', () => {
  // Task 94, AC-2
  it.each(['THREE_MONTHS', 'ONE_YEAR'] as const)('opens on the period given, %s, and goes back to it', (period) => {
    const choice = new ChartChoice(period);
    expect([choice.period(), choice.year()]).toEqual([period, null]);
    expect(choice.params()).toEqual({ period });

    choice.pickYear(2024);
    choice.pickYear(null);
    expect(choice.params()).toEqual({ period });
  });

  it('asks for the picked year alone, and for the period from before once none is picked', () => {
    const choice = new ChartChoice('ONE_YEAR');
    choice.pickPeriod('THREE_MONTHS');

    choice.pickYear(2024);
    expect(choice.params()).toEqual({ year: 2024 });
    choice.pickYear(2025);
    expect(choice.params()).toEqual({ year: 2025 });
    choice.pickYear(null);
    expect(choice.params()).toEqual({ period: 'THREE_MONTHS' });
  });

  it.each(['THREE_MONTHS', 'ONE_YEAR'] as const)('clears the year for a picked period, %s', (period) => {
    const choice = new ChartChoice('ONE_YEAR');
    choice.pickYear(2024);

    choice.pickPeriod(period);
    expect(choice.year()).toBeNull();
    expect(choice.params()).toEqual({ period });
  });
});
