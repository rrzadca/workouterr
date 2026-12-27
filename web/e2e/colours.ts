import { expect } from '@playwright/test';

// Whether the colours of a chart's lines can be told apart (task 109): the check behind every pair of them. How far
// apart two colours look is their distance in OKLab, a colour space made for that, × 100.

type Triple = readonly [number, number, number];
type Matrix = readonly [Triple, Triple, Triple];

const leastDistance = { normal: 15, protanopia: 8, deuteranopia: 8 };
// Of a line with the card behind it (WCAG 1.4.11, graphics).
const leastContrast = 3;

// What a colour looks like with no red or no green cones: Machado, Oliveira and Fernandes (2009), at full severity.
const visions: Readonly<Record<keyof typeof leastDistance, Matrix>> = {
  normal: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
};

const linearToCones: Matrix = [
  [0.4122214708, 0.5363325363, 0.0514459929],
  [0.2119034982, 0.6806995451, 0.1073969566],
  [0.0883024619, 0.2817188376, 0.6299787005],
];
const conesToOklab: Matrix = [
  [0.2104542553, 0.793617785, -0.0040720468],
  [1.9779984951, -2.428592205, 0.4505937099],
  [0.0259040371, 0.7827717662, -0.808675766],
];

function multiply(matrix: Matrix, [x, y, z]: Triple): Triple {
  const [first, second, third] = matrix.map((row) => row[0] * x + row[1] * y + row[2] * z);
  return [first, second, third];
}

function mapTriple([x, y, z]: Triple, change: (part: number) => number): Triple {
  return [change(x), change(y), change(z)];
}

// The browser's `rgb(…)`, as amounts of light from 0 to 1. Any other form, one that is partly transparent too, is an error.
function linearRgb(colour: string): Triple {
  const parts = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(colour);
  if (!parts) {
    throw new Error(`Not an opaque rgb() colour: "${colour}"`);
  }
  return mapTriple([Number(parts[1]), Number(parts[2]), Number(parts[3])], (part) => {
    const share = part / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
}

function distance(one: string, other: string, vision: Matrix) {
  const [first, second] = [one, other].map((colour) => {
    const seen = mapTriple(multiply(vision, linearRgb(colour)), (part) => Math.min(1, Math.max(0, part)));
    return multiply(conesToOklab, mapTriple(multiply(linearToCones, seen), Math.cbrt));
  });
  return 100 * Math.hypot(...first.map((part, index) => part - second[index]));
}

function contrast(one: string, other: string) {
  const [darker, lighter] = [one, other]
    .map((colour) => {
      const [red, green, blue] = linearRgb(colour);
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    })
    .sort((first, second) => first - second);
  return (lighter + 0.05) / (darker + 0.05);
}

// Every pair of the lines' colours apart for each vision, and each colour clear of the card. It names all that fail at once.
export function expectColoursApart(colours: Readonly<Record<string, string>>, cardColour: string) {
  const lines = Object.entries(colours);
  const tooClose = lines.flatMap(([line, colour], index) => [
    ...(contrast(colour, cardColour) < leastContrast
      ? [`${line} on the card: ${contrast(colour, cardColour).toFixed(2)}:1`]
      : []),
    ...lines.slice(index + 1).flatMap(([otherLine, otherColour]) =>
      (Object.keys(visions) as (keyof typeof visions)[])
        .map((vision) => ({ vision, apart: distance(colour, otherColour, visions[vision]) }))
        .filter(({ vision, apart }) => apart < leastDistance[vision])
        .map(({ vision, apart }) => `${line} / ${otherLine}, ${vision}: ${apart.toFixed(1)}`),
    ),
  ]);
  expect(tooClose).toEqual([]);
}
