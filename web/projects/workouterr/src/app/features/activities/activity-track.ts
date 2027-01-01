import type { ActivityRecordingResponse } from '@workouterr/api-client';

// The track of an activity's recording, for its map (project scope, Strava → Activities in the history).

export interface TrackPosition {
  readonly latitude: number;
  readonly longitude: number;
}

export interface ActivityTrack {
  // The positions, cut where nothing says how the device went on: at a pause, and where a position is missing. Never empty;
  // a piece can be one position alone.
  readonly pieces: readonly (readonly TrackPosition[])[];
  readonly start: TrackPosition;
  readonly finish: TrackPosition;
  // The position at one of the recording's moments; null when that moment has none.
  positionAt(seconds: number): TrackPosition | null;
}

// The sport types whose positions are made up: of a course, not of where the user was.
const virtualSportTypes: ReadonlySet<string> = new Set(['VirtualRide', 'VirtualRun', 'VirtualRow']);

// Null when there is nothing to show on a map: fewer than two positions, or a virtual activity.
export function recordedTrack(
  { stretches }: ActivityRecordingResponse,
  sportType: string | null,
): ActivityTrack | null {
  if (sportType !== null && virtualSportTypes.has(sportType)) {
    return null;
  }
  const positions = new Map<number, TrackPosition>();
  const pieces: TrackPosition[][] = [];
  for (const { points } of stretches) {
    let piece: TrackPosition[] | null = null;
    for (const { seconds, latitude, longitude } of points) {
      if (latitude === null || longitude === null) {
        piece = null;
        continue;
      }
      const position = { latitude, longitude };
      positions.set(seconds, position);
      if (piece) {
        piece.push(position);
      } else {
        piece = [position];
        pieces.push(piece);
      }
    }
  }
  const all = pieces.flat();
  if (all.length < 2) {
    return null;
  }
  return {
    pieces,
    start: all[0],
    finish: all[all.length - 1],
    positionAt: (seconds) => positions.get(seconds) ?? null,
  };
}
