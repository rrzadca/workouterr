using Workouterr.Domain.Progression;

namespace Workouterr.Domain.Sessions;

/// <summary>A finished session, as much of it as prefill needs: when it started and its exercises in order.</summary>
public sealed record PastSession(DateTimeOffset StartedAt, IReadOnlyList<PastSessionExercise> Exercises);

/// <summary>
/// An exercise of a <see cref="PastSession"/>. A routine entry's exercise (<see cref="SessionExerciseKind.Routine"/>)
/// has the entry's progression strategy (as the routine holds it now) and the mark set in that session; a swapped or
/// extra one has neither. A swapped exercise keeps the routine entry it replaced.
/// </summary>
/// <param name="LoggedSets">How many of its sets were logged; 0 means skipped.</param>
public sealed record PastSessionExercise(
    Guid Id,
    Guid ExerciseId,
    SessionExerciseKind Kind,
    Target? Target,
    int LoggedSets,
    Guid? RoutineEntryId = null,
    ProgressionStrategy? Strategy = null,
    ProgressionMark? Mark = null);
