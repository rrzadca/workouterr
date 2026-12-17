import type {
  ExerciseRecordsResponse,
  ExerciseResponse,
  PersonalRecordResponse,
  RecordResponse,
} from '@workouterr/api-client';
import { sessionDate } from '../history/history-format';
import { formatSet, formatWeight, type ValueFormat } from '../session/services/session-format';

// How the progress page shows personal records (docs/design/screens/ProgressScreen.jsx, records cards). The records
// are the API's (project scope, Progress → Personal records): this only writes them. Each date is the one of the
// session that first set the record, on the clock of the time zone it was done in.

export interface RecordView {
  // The record as a set: `80 kg × 8`, `12 reps`, `1:30`, with `/side` for a per-side exercise.
  readonly valueText: string;
  readonly date: string;
}

export interface RepMaxRow {
  readonly reps: number;
  // The best weight for that many reps: `80 kg`, `20 kg/side`.
  readonly weightText: string;
  readonly date: string;
}

// One exercise's records: the best one (null until a set counts) and, for WEIGHT_REPS, the rep-max table.
export function exerciseRecords(records: ExerciseRecordsResponse, format: ValueFormat) {
  return {
    best: records.best ? recordView(records.best, format) : null,
    repMaxes: records.repMaxes.map((repMax): RepMaxRow => ({
      reps: repMax.reps ?? 0,
      weightText: formatWeight(repMax, format),
      date: dateOf(repMax, format),
    })),
  };
}

export interface PersonalRecordRow extends RecordView {
  readonly exercise: ExerciseResponse;
}

// Every exercise's best record, by exercise name in the language on screen. A record of an exercise not in the list
// is left out (the list is the exercises loaded for the picker, which has every exercise used in a session).
export function personalRecordRows(
  records: readonly PersonalRecordResponse[],
  exercises: readonly ExerciseResponse[],
  formatOf: (exercise: ExerciseResponse) => ValueFormat,
  language: string,
): PersonalRecordRow[] {
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  return records
    .flatMap((personal) => {
      const exercise = byId.get(personal.exerciseId);
      return exercise ? [{ exercise, ...recordView(personal.record, formatOf(exercise)) }] : [];
    })
    .sort((first, second) => first.exercise.name.localeCompare(second.exercise.name, language));
}

function recordView(record: RecordResponse, format: ValueFormat): RecordView {
  return { valueText: formatSet(record, format), date: dateOf(record, format) };
}

function dateOf(record: RecordResponse, format: ValueFormat) {
  return sessionDate(record, format.language, { dateStyle: 'medium' });
}
