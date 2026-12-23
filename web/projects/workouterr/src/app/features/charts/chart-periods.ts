import type { ChartPeriod } from '@workouterr/api-client';

// The period every chart opens on (project scope, Progress).
export const firstPeriod: ChartPeriod = 'ONE_YEAR';

// The periods a chart offers unless its card says otherwise (`ChartCard.periods`): not `ALL`, which the FTP chart alone
// has.
export const usualPeriods: readonly ChartPeriod[] = ['THREE_MONTHS', 'ONE_YEAR'];
