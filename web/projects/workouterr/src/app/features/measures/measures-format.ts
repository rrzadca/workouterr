import type { BodyMeasuresResponse } from '@workouterr/api-client';

// The four measures, in the order the page and the form show them. Each is one field of the API's answers, by its name
// (the last values) or with `Cm` (an entry).
export const measureNames = ['chest', 'arm', 'waist', 'leg'] as const;
export type MeasureName = (typeof measureNames)[number];

export function valueIn(entry: Omit<BodyMeasuresResponse, 'id' | 'date'>, name: MeasureName) {
  return entry[`${name}Cm`];
}

// An average or a difference of averages: always with the one decimal the API rounds it to ("82.0").
export function formatAverage(value: number, language: string) {
  return new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    useGrouping: false,
  }).format(value);
}
