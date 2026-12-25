import type { ChartPeriod } from '@workouterr/api-client';

// The periods a chart offers unless its card says otherwise (`ChartCard.periods`): not `ALL`, which only the two on
// the Measures page have. Which one a chart opens on, its own code says: there is no usual one (task 94).
export const usualPeriods: readonly ChartPeriod[] = ['THREE_MONTHS', 'ONE_YEAR'];
