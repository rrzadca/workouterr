import type { BodyEntryKind } from '../body-api';

// A tile of the Latest card that opens the list of its entries. The BMI's has none.
export type LatestTile = 'ftp' | 'weight';

// The kind of entries behind a tile.
export const entryKindOf = (tile: LatestTile): BodyEntryKind => (tile === 'ftp' ? 'ftp' : 'weights');
