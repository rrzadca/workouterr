import type { BodyEntryKind } from '../body-api';
import type { MeasureName } from '../measures-format';

// A tile of the Latest card.
export type LatestTile = 'weight' | MeasureName;

// The kind of entries behind a tile: every measure's are the same, as an entry holds them all.
export function entryKindOf(tile: LatestTile): BodyEntryKind {
  return tile === 'weight' ? 'weights' : 'measures';
}
