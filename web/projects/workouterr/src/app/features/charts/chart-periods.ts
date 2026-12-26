import type { ChartPeriod } from '@workouterr/api-client';

// The periods a chart offers unless its card says otherwise (`ChartCard.periods`): not `ALL`, which the charts without a
// select of years have (tasks 78, 95 and 96). Which one a chart opens on, its own code says: there is no usual one (task 94).
export const usualPeriods: readonly ChartPeriod[] = ['THREE_MONTHS', 'ONE_YEAR'];
