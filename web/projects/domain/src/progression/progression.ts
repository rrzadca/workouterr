import { addDecimals } from '../decimals';
import { required } from '../metric-values';
import { ProgressionMark } from './progression-mark';
import { ProgressionStrategy } from './progression-strategy';
import { Target } from './target';

/**
 * The next session's target from this session's target and the mark set on it (`project-scope.md`, Routines →
 * Progression rules), as `ProgressionRules.Apply` in the API. It applies to the target, never to the logged values.
 * Throws when the target or the strategy doesn't hold what its metrics need.
 */
export function applyProgression(target: Target, mark: ProgressionMark, strategy: ProgressionStrategy): Target {
  if (mark === 'KEEP') {
    return target;
  }

  const increase = mark === 'INCREASE';
  switch (strategy.metrics) {
    case 'WEIGHT_REPS':
      return applyRepLadder(target, increase, strategy);
    case 'REPS':
      return { ...target, reps: step(required(target.reps), 1, increase) };
    case 'TIME':
      return {
        ...target,
        timeSeconds: step(required(target.timeSeconds), required(strategy.timeStepSeconds), increase),
      };
  }
}

// Double progression: reps move one rung; past either end of the ladder, the weight moves one step and the reps wrap
// to the other end. Reps off the ladder move to the next rung in that direction; beyond the top or below the bottom
// they count as that rung. The weight is computed, so it goes through exact decimal sums.
function applyRepLadder(target: Target, increase: boolean, strategy: ProgressionStrategy): Target {
  const ladder = strategy.repLadder;
  if (!ladder?.length) {
    throw new Error('WEIGHT_REPS needs a rep ladder.');
  }
  const bottom = ladder[0];
  const top = ladder[ladder.length - 1];
  const weightStep = required(strategy.weightStep);
  const weight = required(target.weight);
  const reps = Math.min(Math.max(required(target.reps), bottom), top);

  if (increase) {
    return reps < top
      ? { ...target, reps: ladder.find((rung) => rung > reps) }
      : { ...target, weight: addDecimals(weight, weightStep), reps: bottom };
  }

  if (reps > bottom) {
    return { ...target, reps: [...ladder].reverse().find((rung) => rung < reps) };
  }

  // At the bottom rung: the weight goes down one step, clamped at 0 kg; already at 0 kg, nothing changes.
  return weight === 0 ? target : { ...target, weight: Math.max(0, addDecimals(weight, -weightStep)), reps: top };
}

// REPS only and TIME only: one step up, or one step down unless that would end below one step.
function step(value: number, stepSize: number, increase: boolean) {
  if (increase) {
    return value + stepSize;
  }
  return value - stepSize >= stepSize ? value - stepSize : value;
}
