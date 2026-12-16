/**
 * Where an exercise in a session comes from: a routine entry, a swap for one (the entry it replaced is kept), or an
 * extra exercise added in the session. Only a routine entry's exercise has a progression strategy and a mark.
 */
export type SessionExerciseKind = 'ROUTINE' | 'SWAPPED' | 'EXTRA';
