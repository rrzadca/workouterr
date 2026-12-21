import { ladderFields, ladderUnitOf, newLadderFor } from './ladder';

describe('ladderUnitOf', () => {
  it('gives weight + reps a rep ladder, weight + time a time ladder and the others none', () => {
    expect(ladderUnitOf('WEIGHT_REPS')).toBe('reps');
    expect(ladderUnitOf('WEIGHT_TIME')).toBe('seconds');
    expect(ladderUnitOf('REPS')).toBeNull();
    expect(ladderUnitOf('TIME')).toBeNull();
  });
});

describe('newLadderFor', () => {
  it('starts a rep ladder at 8 / 10 / 12 and a time ladder at 30 / 45 / 60 s', () => {
    expect(newLadderFor('WEIGHT_REPS')).toEqual({ unit: 'reps', rungs: [8, 10, 12] });
    expect(newLadderFor('WEIGHT_TIME')).toEqual({ unit: 'seconds', rungs: [30, 45, 60] });
    expect(newLadderFor('TIME')).toBeNull();
  });
});

describe('ladderFields', () => {
  it('fills the request field of the ladder’s unit and leaves the other null', () => {
    expect(ladderFields({ unit: 'reps', rungs: [8, 10] })).toEqual({ repLadder: [8, 10], timeLadder: null });
    expect(ladderFields({ unit: 'seconds', rungs: [45] })).toEqual({ repLadder: null, timeLadder: [45] });
    expect(ladderFields(null)).toEqual({ repLadder: null, timeLadder: null });
  });
});
