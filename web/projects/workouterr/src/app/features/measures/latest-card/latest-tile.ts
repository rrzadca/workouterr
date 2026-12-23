import type { BodyEntryKind } from '../body-api';
import type { MeasureName } from '../measures-format';

// A tile of the Latest card.
export type LatestTile = 'weight' | MeasureName | 'ftp';

// The kind of entries behind a tile: every measure's are the same, as an entry holds them all.
export function entryKindOf(tile: LatestTile): BodyEntryKind {
  switch (tile) {
    case 'weight':
      return 'weights';
    case 'ftp':
      return 'ftp';
    default:
      return 'measures';
  }
}
