import type { TranslocoService } from '@jsverse/transloco';
import type { TrackedMetrics } from '@workouterr/api-client';
import { tracksWeight } from '@workouterr/domain';
import { formatDecimal, formatSeconds } from '../../../core/utils/format';
import type { SetValues } from './session-changes';

// How the session screen writes values (docs/design/screens/kit.jsx: fmtVal, fmtTarget, fmtLogged). The words come
// from the caller's translations (`session.values.*`), the numbers in the language's format.
export interface ValueFormat {
  metrics: TrackedMetrics;
  perSide: boolean;
  language: string;
  translate: (key: string, params: Record<string, unknown>) => string;
}

// An exercise's format: its metrics, in the language on screen, with the words from Transloco.
export function valueFormatOf(
  exercise: Pick<ValueFormat, 'metrics' | 'perSide'>,
  language: string,
  transloco: Pick<TranslocoService, 'translate'>,
): ValueFormat {
  return {
    metrics: exercise.metrics,
    perSide: exercise.perSide,
    language,
    translate: (key, params) => transloco.translate(key, params),
  };
}

// One set: `40 kg × 10`, `12 reps`, `1:30`, `32 kg × 45 s`, each with `/side` for a per-side exercise.
export function formatSet(values: SetValues, format: ValueFormat) {
  switch (format.metrics) {
    case 'WEIGHT_REPS':
      return withSide(`${weight(values, format)} × ${values.reps ?? 0}`, format);
    case 'REPS':
      return format.translate(format.perSide ? 'session.values.repsPerSide' : 'session.values.reps', {
        reps: values.reps ?? 0,
      });
    case 'TIME':
      return withSide(formatSeconds(values.timeSeconds ?? 0), format);
    case 'WEIGHT_TIME':
      return withSide(`${weight(values, format)} × ${formatSeconds(values.timeSeconds ?? 0)}`, format);
  }
}

// The target for a number of sets: `3 × 10 @ 40 kg`, `3 × 12`, `2 × 1:30`, `3 × 45 s @ 32 kg`.
export function formatTarget(setCount: number, target: SetValues, format: ValueFormat) {
  switch (format.metrics) {
    case 'WEIGHT_REPS':
      return `${setCount} × ${withSide(String(target.reps ?? 0), format)} @ ${weight(target, format)}`;
    case 'REPS':
      return `${setCount} × ${withSide(String(target.reps ?? 0), format)}`;
    case 'TIME':
      return `${setCount} × ${withSide(formatSeconds(target.timeSeconds ?? 0), format)}`;
    case 'WEIGHT_TIME':
      return `${setCount} × ${withSide(formatSeconds(target.timeSeconds ?? 0), format)} @ ${weight(target, format)}`;
  }
}

// Every set logged last time: `10 · 10 · 9 @ 40 kg` when the weight stayed the same, else each set's own
// (`40 × 10 · 42.5 × 8 kg`). A weighted set alone reads as a set: `40 kg × 10`, `32 kg × 45 s`.
export function formatLoggedSets(sets: readonly SetValues[], format: ValueFormat) {
  if (sets.length === 0) {
    return '—';
  }
  if (sets.length === 1 && tracksWeight(format.metrics)) {
    return formatSet(sets[0], format);
  }
  switch (format.metrics) {
    case 'WEIGHT_REPS': {
      const sameWeight = sets.every((set) => set.weight === sets[0].weight);
      if (sameWeight) {
        return `${withSide(sets.map((set) => set.reps ?? 0).join(' · '), format)} @ ${weight(sets[0], format)}`;
      }
      const each = sets.map((set) => `${formatDecimal(set.weight ?? 0, format.language)} × ${set.reps ?? 0}`);
      return withSide(format.translate('session.values.weight', { value: each.join(' · ') }), format);
    }
    case 'REPS':
      return withSide(sets.map((set) => set.reps ?? 0).join(' · '), format);
    case 'TIME':
      return withSide(sets.map((set) => formatSeconds(set.timeSeconds ?? 0)).join(' · '), format);
    case 'WEIGHT_TIME': {
      const sameWeight = sets.every((set) => set.weight === sets[0].weight);
      const times = sets.map((set) => formatSeconds(set.timeSeconds ?? 0));
      if (sameWeight) {
        return `${withSide(times.join(' · '), format)} @ ${weight(sets[0], format)}`;
      }
      const each = sets.map((set, index) => `${formatDecimal(set.weight ?? 0, format.language)} × ${times[index]}`);
      return withSide(format.translate('session.values.weight', { value: each.join(' · ') }), format);
    }
  }
}

// A set's weight alone: `80 kg`, `20 kg/side`.
export function formatWeight(values: SetValues, format: ValueFormat) {
  return withSide(weight(values, format), format);
}

function weight(values: SetValues, format: ValueFormat) {
  return format.translate('session.values.weight', { value: formatDecimal(values.weight ?? 0, format.language) });
}

function withSide(text: string, format: ValueFormat) {
  return format.perSide ? format.translate('session.values.perSide', { value: text }) : text;
}

// The live session's elapsed time (docs/design/screens/kit.jsx: fmtClock): `0:42:05`, `1:12:00`.
export function formatClock(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

// A moment as a `datetime-local` field's value, in the device's time zone, to the minute: `2026-11-28T18:05`.
export function toDateTimeLocal(iso: string) {
  const date = new Date(iso);
  const two = (value: number) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}` +
    `T${two(date.getHours())}:${two(date.getMinutes())}`
  );
}

// A `datetime-local` field's value (the device's time zone) as an ISO moment; null when it can't be read.
export function fromDateTimeLocal(text: string) {
  const date = new Date(text);
  return text === '' || Number.isNaN(date.getTime()) ? null : date.toISOString();
}
