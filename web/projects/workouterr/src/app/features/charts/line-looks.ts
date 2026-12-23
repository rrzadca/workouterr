// What tells one line of a chart from another, for the drawing, the legend and the box: the colour's token (and its
// Tailwind class) and the marker, an SVG path in a 10 × 10 box, so colour is never the only difference. Every pair of
// colours was checked for normal vision and the two common red-green colour blindnesses, in both themes. The first five
// are named after the Measures chart's lines, which had them first.
export interface LineLook {
  readonly token: string;
  readonly colourClass: string;
  readonly marker: string;
}

const looks = {
  circle: {
    token: '--chart-weight',
    colourClass: 'text-chart-weight',
    marker: 'M0 5A5 5 0 1 1 10 5A5 5 0 1 1 0 5Z',
  },
  square: { token: '--chart-chest', colourClass: 'text-chart-chest', marker: 'M0.5 0.5H9.5V9.5H0.5Z' },
  triangle: { token: '--chart-arm', colourClass: 'text-chart-arm', marker: 'M5 0L10 9.5H0Z' },
  diamond: { token: '--chart-waist', colourClass: 'text-chart-waist', marker: 'M5 0L10 5L5 10L0 5Z' },
  // Pointing down.
  pin: {
    token: '--chart-leg',
    colourClass: 'text-chart-leg',
    marker: 'M5 10C4 7.5 1.5 6 1.5 3.5A3.5 3.5 0 0 1 8.5 3.5C8.5 6 6 7.5 5 10Z',
  },
  star: {
    token: '--chart-sixth',
    colourClass: 'text-chart-sixth',
    marker: 'M5 0.2L6.4 3.5L9.9 3.8L7.2 6.1L8.1 9.6L5 7.7L1.9 9.6L2.8 6.1L0.1 3.8L3.6 3.5Z',
  },
} satisfies Record<string, LineLook>;

export const lineLooks: Readonly<Record<keyof typeof looks, LineLook>> = looks;
