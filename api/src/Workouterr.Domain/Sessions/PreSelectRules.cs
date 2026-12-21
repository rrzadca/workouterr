using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Sessions;

/// <summary>
/// The mark the app pre-selects for a routine entry's exercise in a session (<c>project-scope.md</c>, Session tracking
/// → Per exercise in a session). Swapped and extra exercises have no mark, so this isn't asked for them.
/// </summary>
public static class PreSelectRules
{
    /// <summary>
    /// Increase when each of the routine's sets was logged and met or beat the target on every tracked metric, else
    /// keep; decrease is never pre-selected. The routine's sets are the first <paramref name="routineSetCount"/>
    /// sets: sets added after them are ignored, and with sets removed in the session, not all of them were logged.
    /// </summary>
    /// <param name="routineSetCount">The routine entry's number of sets.</param>
    /// <exception cref="ArgumentException">A logged set or the target lacks a value its metrics need.</exception>
    public static ProgressionMark Mark(
        TrackedMetrics metrics, Target target, int routineSetCount, IReadOnlyList<SessionSet> sets)
    {
        var routineSetsMetTarget = sets.Count >= routineSetCount
            && sets.Take(routineSetCount).All(set => set.Logged && MeetsTarget(set, target, metrics));
        return routineSetsMetTarget ? ProgressionMark.Increase : ProgressionMark.Keep;
    }

    private static bool MeetsTarget(SessionSet set, Target target, TrackedMetrics metrics) => metrics switch
    {
        TrackedMetrics.WeightReps => Required(set.Weight) >= Required(target.Weight)
            && Required(set.Reps) >= Required(target.Reps),
        TrackedMetrics.Reps => Required(set.Reps) >= Required(target.Reps),
        TrackedMetrics.Time => Required(set.TimeSeconds) >= Required(target.TimeSeconds),
        TrackedMetrics.WeightTime => Required(set.Weight) >= Required(target.Weight)
            && Required(set.TimeSeconds) >= Required(target.TimeSeconds),
        _ => throw new ArgumentOutOfRangeException(nameof(metrics), metrics, "Unknown tracked metrics."),
    };
}
