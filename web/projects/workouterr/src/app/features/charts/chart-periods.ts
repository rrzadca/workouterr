import type { ChartPeriod } from '@workouterr/api-client';

// The period a chart opens on unless its own code says otherwise (project scope, Progress): the two on the Measures page
// each name their own.
export const usualFirstPeriod: ChartPeriod = 'ONE_YEAR';

// The periods a chart offers unless its card says otherwise (`ChartCard.periods`): not `ALL`, which the FTP chart alone
// has.
export const usualPeriods: readonly ChartPeriod[] = ['THREE_MONTHS', 'ONE_YEAR'];
