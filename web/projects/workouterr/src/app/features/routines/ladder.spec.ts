import { isEmptyLadder, ladderFields, ladderUnitOf, newLadderFor, storedLadder, withRungs } from './ladder';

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

describe('storedLadder', () => {
  const entry = { id: 'entry', exerciseId: 'carry', sets: 3, restSeconds: 90, repLadder: null, timeLadder: [30, 45] };

  it('gives the stored rungs of the unit asked for, and none of the other', () => {
    expect(storedLadder(entry, 'seconds')).toEqual({ unit: 'seconds', rungs: [30, 45] });
    expect(storedLadder(entry, 'reps')).toEqual({ unit: 'reps', rungs: [] });
    expect(storedLadder(entry, null)).toBeNull();
  });

  it('gives the ladder that was stored when no unit is asked for', () => {
    expect(storedLadder(entry)).toEqual({ unit: 'seconds', rungs: [30, 45] });
    expect(storedLadder({ ...entry, repLadder: [8, 10], timeLadder: undefined })).toEqual({
      unit: 'reps',
      rungs: [8, 10],
    });
    expect(storedLadder({ ...entry, timeLadder: undefined })).toBeNull();
  });
});

describe('isEmptyLadder', () => {
  it('is true only for a ladder without a rung', () => {
    expect(isEmptyLadder({ unit: 'seconds', rungs: [] })).toBe(true);
    expect(isEmptyLadder(withRungs({ unit: 'seconds', rungs: [] }, [45]))).toBe(false);
    expect(isEmptyLadder(null)).toBe(false);
  });
});
