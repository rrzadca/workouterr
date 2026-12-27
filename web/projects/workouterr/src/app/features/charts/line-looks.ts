// What tells one line of a chart from another, for the drawing, the legend and the box: the colour's token (and its
// Tailwind class) and the marker, an SVG path in a 10 × 10 box, so colour is never the only difference. Every pair of
// colours on one chart was checked for normal vision and the two common red-green colour blindnesses, in both themes. The
// colours of the six looks are named after their marker, as a look is no page's own; a line can take another (`inColour`).
export interface LineColour {
  readonly token: string;
  readonly colourClass: string;
}

export interface LineLook extends LineColour {
  readonly marker: string;
  // For a chart with too many points for markers: the line is told apart by its stroke instead.
  readonly stroke?: LineStroke;
}

export type LineStroke = 'thick' | 'thin' | 'dashed';

// Widths in pixels; the dashes and the gaps between them too.
export const lineStrokes: Readonly<Record<LineStroke, { width: number; dashes: readonly number[] | null }>> = {
  thick: { width: 4, dashes: null },
  thin: { width: 1.5, dashes: null },
  dashed: { width: 2, dashes: [5, 3.5] },
};

const looks = {
  circle: {
    token: '--chart-circle',
    colourClass: 'text-chart-circle',
    marker: 'M0 5A5 5 0 1 1 10 5A5 5 0 1 1 0 5Z',
  },
  square: { token: '--chart-square', colourClass: 'text-chart-square', marker: 'M0.5 0.5H9.5V9.5H0.5Z' },
  triangle: { token: '--chart-triangle', colourClass: 'text-chart-triangle', marker: 'M5 0L10 9.5H0Z' },
  diamond: { token: '--chart-diamond', colourClass: 'text-chart-diamond', marker: 'M5 0L10 5L5 10L0 5Z' },
  // Pointing down.
  pin: {
    token: '--chart-pin',
    colourClass: 'text-chart-pin',
    marker: 'M5 10C4 7.5 1.5 6 1.5 3.5A3.5 3.5 0 0 1 8.5 3.5C8.5 6 6 7.5 5 10Z',
  },
  star: {
    token: '--chart-star',
    colourClass: 'text-chart-star',
    marker: 'M5 0.2L6.4 3.5L9.9 3.8L7.2 6.1L8.1 9.6L5 7.7L1.9 9.6L2.8 6.1L0.1 3.8L3.6 3.5Z',
  },
} satisfies Record<string, LineLook>;

export const lineLooks: Readonly<Record<keyof typeof looks, LineLook>> = looks;

// Colours that belong to no marker, for the lines that ask for one (task 109). Not among the looks: the volume chart takes
// those by their place in the list.
export const lineColours = {
  orange: { token: '--chart-orange', colourClass: 'text-chart-orange' },
  red: { token: '--chart-red', colourClass: 'text-chart-red' },
  blue: { token: '--chart-blue', colourClass: 'text-chart-blue' },
} as const satisfies Record<string, LineColour>;

// A look with its own marker, in another colour: one of `lineColours`, or another look's.
export function inColour(look: LineLook, { token, colourClass }: LineColour): LineLook {
  return { ...look, token, colourClass };
}

// The look of the bars behind the lines (`ChartLine.isBars`): neutral, and not one of the lines' looks.
export const barLook: LineLook = {
  token: '--chart-total',
  colourClass: 'text-chart-total',
  marker: 'M2 0H8V10H2Z',
};

// The look of a line's trend: the line's own colour, dashed.
export function trendLook(look: LineLook): LineLook {
  return { ...look, stroke: 'dashed' };
}

// The look of a trend over the bars: another grey, as the bars' own can't be seen on them.
export const barTrendLook: LineLook = trendLook({
  ...barLook,
  token: '--chart-total-trend',
  colourClass: 'text-chart-total-trend',
});
