import type { BodyEntryKind } from '../body-api';

// A tile of the Latest card that opens the list of its entries.
export type EntriesTile = 'ftp' | 'weight';

// A tile of the Latest card that opens a dialog. The BMI has no entries: its tile opens the ranges.
export type LatestTile = EntriesTile | 'bmi';

// The kind of entries behind a tile.
export const entryKindOf = (tile: EntriesTile): BodyEntryKind => (tile === 'ftp' ? 'ftp' : 'weights');
