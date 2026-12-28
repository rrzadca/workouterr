using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;

namespace Workouterr.Domain.Sessions;

/// <summary>A finished session, as much of it as prefill needs: when it started and its exercises in order.</summary>
public sealed record PastSession(DateTimeOffset StartedAt, IReadOnlyList<PastSessionExercise> Exercises);

/// <summary>
/// An exercise of a <see cref="PastSession"/>. A routine entry's exercise (<see cref="SessionExerciseKind.Routine"/>)
/// has the entry's progression strategy (as the routine holds it now) and the mark set in that session; a swapped or
/// extra one has neither. A swapped exercise keeps the routine entry it replaced.
/// </summary>
/// <param name="Sets">Its sets in order, the ones not logged too; none logged means skipped.</param>
/// <param name="RoutineSetCount">The routine entry's number of sets, as the routine holds it now; null for a swapped
/// or extra exercise.</param>
public sealed record PastSessionExercise(
    Guid Id,
    Guid ExerciseId,
    SessionExerciseKind Kind,
    TrackedMetrics Metrics,
    Target? Target,
    IReadOnlyList<SessionSet> Sets,
    Guid? RoutineEntryId = null,
    int? RoutineSetCount = null,
    ProgressionStrategy? Strategy = null,
    ProgressionMark? Mark = null);
