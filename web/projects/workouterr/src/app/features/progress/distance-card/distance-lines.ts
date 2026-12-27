import { type LineLook, lineLooks } from '../../charts/line-looks';

// The two distance charts of the Progress page (project scope, Progress): where each asks, its title, and the lines it
// can have, in the order of the legend, each always in the same look. A line is named by its sport type, whose name is
// under `sports` in the translation files. Which activities count on a line is the API's to say
// (`DistanceChartEndpoints`), and so is the total of them all, which only the rides have.
export type DistanceChartName = 'bike' | 'onFoot';

interface DistanceChart {
  readonly url: string;
  readonly titleId: string;
  readonly titleKey: string;
  // The name of the bars and of the total in the header; null for a chart without them.
  readonly totalKey: string | null;
  readonly lines: readonly { readonly sportType: string; readonly look: LineLook }[];
}

export const distanceCharts: Readonly<Record<DistanceChartName, DistanceChart>> = {
  bike: {
    url: '/api/progress/distances/bike',
    titleId: 'progress-distances-bike',
    titleKey: 'progress.distances.bikeTitle',
    totalKey: 'progress.distances.allRides',
    lines: [
      { sportType: 'Ride', look: lineLooks.circle },
      { sportType: 'GravelRide', look: lineLooks.square },
      { sportType: 'MountainBikeRide', look: lineLooks.triangle },
      { sportType: 'EMountainBikeRide', look: lineLooks.diamond },
      { sportType: 'VirtualRide', look: lineLooks.pin },
      { sportType: 'EBikeRide', look: lineLooks.star },
    ],
  },
  onFoot: {
    url: '/api/progress/distances/on-foot',
    titleId: 'progress-distances-on-foot',
    titleKey: 'progress.distances.onFootTitle',
    totalKey: null,
    lines: [
      { sportType: 'Walk', look: lineLooks.circle },
      { sportType: 'Hike', look: lineLooks.square },
      { sportType: 'Run', look: lineLooks.triangle },
    ],
  },
};
