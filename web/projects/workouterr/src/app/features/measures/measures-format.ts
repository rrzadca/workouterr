import type { BodyMeasuresResponse } from '@workouterr/api-client';

// The four measures, in the order the page and the form show them. Each is one field of the API's answers, by its name
// (the last values) or with `Cm` (an entry).
export const measureNames = ['chest', 'arm', 'waist', 'leg'] as const;
export type MeasureName = (typeof measureNames)[number];

export function valueIn(entry: Omit<BodyMeasuresResponse, 'id' | 'date'>, name: MeasureName) {
  return entry[`${name}Cm`];
}

// A week's average or a BMI: always with the one decimal the API rounds it to ("82.0").
export function formatAverage(value: number, language: string) {
  return formatWithDecimals(value, 1, language);
}

// Watts per kilogram: always with the two decimals the API rounds them to ("3.20").
export function formatWattsPerKilogram(value: number, language: string) {
  return formatWithDecimals(value, 2, language);
}

function formatWithDecimals(value: number, decimals: number, language: string) {
  return new Intl.NumberFormat(language, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: false,
  }).format(value);
}
