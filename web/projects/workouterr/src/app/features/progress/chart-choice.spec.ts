import { ChartChoice } from './chart-choice';

// Task 92, AC-16 and AC-17
describe('ChartChoice', () => {
  it('opens on 1 year, without a calendar year', () => {
    const choice = new ChartChoice();

    expect([choice.period(), choice.year()]).toEqual(['ONE_YEAR', null]);
    expect(choice.params()).toEqual({ period: 'ONE_YEAR' });
  });

  it('asks for the picked year alone, and for the period from before once none is picked', () => {
    const choice = new ChartChoice();
    choice.pickPeriod('THREE_MONTHS');

    choice.pickYear(2024);
    expect(choice.params()).toEqual({ year: 2024 });
    choice.pickYear(2025);
    expect(choice.params()).toEqual({ year: 2025 });
    choice.pickYear(null);
    expect(choice.params()).toEqual({ period: 'THREE_MONTHS' });
  });

  it.each(['THREE_MONTHS', 'ONE_YEAR'] as const)('clears the year for a picked period, %s', (period) => {
    const choice = new ChartChoice();
    choice.pickYear(2024);

    choice.pickPeriod(period);
    expect(choice.year()).toBeNull();
    expect(choice.params()).toEqual({ period });
  });
});
